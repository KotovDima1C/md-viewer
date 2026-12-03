using System.Diagnostics;
using System.Net;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Markdig;
using Markdig.Extensions.AutoIdentifiers;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;

namespace MdViewer;

/// <summary>
/// Окно просмотра. Markdown рендерится в HTML через Markdig и отдаётся встроенному
/// движку Edge (WebView2) с виртуального адреса https://md.local/&lt;абсолютный путь&gt;,
/// поэтому относительные картинки и ссылки на соседние .md работают как в браузере.
/// Скрипты из .md заблокированы политикой CSP: выполняется только наш переключатель темы
/// (он помечен случайным nonce, который чужой файл узнать не может).
/// </summary>
sealed class MainForm : Form
{
    const string Host = "md.local";
    const string Origin = "https://" + Host + "/";

    static readonly string[] MarkdownExt = [".md", ".markdown", ".mdown", ".mkd", ".mkdn", ".mdwn"];

    static readonly MarkdownPipeline Pipeline = new MarkdownPipelineBuilder()
        // Якоря заголовков как на GitHub: «## 1. Настройка окружения» → #1-настройка-окружения.
        // По умолчанию Markdig выкидывает кириллицу (получается #section-1) и ведущие цифры —
        // ссылки на разделы русских документов не срабатывали. Подключить до UseAdvancedExtensions:
        // второй раз то же расширение не добавляется, остаётся наше.
        .UseAutoIdentifiers(AutoIdentifierOptions.GitHub)
        .UseAdvancedExtensions()   // таблицы, списки задач, сноски, автоссылки…
        .UseYamlFrontMatter()      // не показывать служебный блок --- … --- в начале файла
        .Build();

    static readonly Lazy<string> Css = new(() => Resource("highlight.css") + "\n" + Resource("style.css")); // наши стили последними — они главнее

    // Большие библиотеки отдаются отдельными файлами и грузятся, только когда нужны:
    // highlight.js (~300 КБ) — если есть код с указанным языком, mermaid (~3,5 МБ) — если есть диаграмма
    const string AssetPrefix = Origin + "__md-viewer/";
    const string HighlightUrl = AssetPrefix + "highlight.js?v=11.12.0";
    const string MermaidUrl = AssetPrefix + "mermaid.js?v=11.17.2";
    static readonly Dictionary<string, Lazy<byte[]>> Assets = new()
    {
        ["highlight.js"] = new(() => ResourceBytes("highlight.js")),
        ["mermaid.js"] = new(() => ResourceBytes("mermaid.js")),
    };

    static byte[] ResourceBytes(string name)
    {
        using var s = typeof(MainForm).Assembly.GetManifestResourceStream(name)!;
        using var ms = new MemoryStream();
        s.CopyTo(ms);
        return ms.ToArray();
    }

    static string Resource(string name)
    {
        using var s = typeof(MainForm).Assembly.GetManifestResourceStream(name)!;
        using var r = new StreamReader(s);
        return r.ReadToEnd();
    }

    internal static readonly string AppDataDir =
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "md-viewer");

    // Контроллер движка создаём сами (без WinForms-обёртки), чтобы получать нажатия клавиш:
    // иначе Esc, Ctrl+W и прочие уходят в страницу и до окна не доходят.
    CoreWebView2Controller? ctl;
    CoreWebView2? Core => ctl?.CoreWebView2;
    // Тема: system / light / dark. Хранится в %LOCALAPPDATA%\md-viewer\theme.txt
    static volatile string themeMode = LoadThemeMode();
    // Содержание закреплено панелью слева (кнопка «Закрепить» в карточке). %LOCALAPPDATA%\md-viewer\toc.txt
    static volatile bool tocPinned = LoadTocPinned();
    static readonly string Nonce = Convert.ToBase64String(RandomNumberGenerator.GetBytes(18));
    readonly System.Windows.Forms.Timer reloadTimer = new() { Interval = 150 };
    readonly Task<string> firstRender;
    readonly string firstFile;
    string currentFile;
    FileSystemWatcher? watcher;

    public MainForm(string file)
    {
        firstFile = currentFile = file;
        // Рендерим Markdown параллельно с запуском движка — экономит время до первой картинки.
        firstRender = Task.Run(() => BuildPage(file));

        Text = Title(file);
        using (var ico = typeof(MainForm).Assembly.GetManifestResourceStream("app.ico"))
            if (ico != null) Icon = new Icon(ico); // все размеры: заголовок, панель задач, Alt+Tab
        AutoScaleMode = AutoScaleMode.Dpi;
        StartPosition = FormStartPosition.WindowsDefaultLocation;
        LoadBounds();

        BackColor = BgColor(); // без белой вспышки в тёмной теме

        reloadTimer.Tick += (_, _) => { reloadTimer.Stop(); Core?.Reload(); };
        FormClosing += (_, _) => SaveBounds();
        FormClosed += (_, _) => { watcher?.Dispose(); ctl?.Close(); };
        Resize += (_, _) =>
        {
            if (ctl == null) return;
            ctl.IsVisible = WindowState != FormWindowState.Minimized;
            ctl.Bounds = ClientRectangle;
        };
        Activated += (_, _) => ctl?.MoveFocus(CoreWebView2MoveFocusReason.Programmatic);
        HandleCreated += (_, _) => ApplyTitleBar();
        // Системная тема Windows поменялась — подстроиться, если выбран режим «как в системе»
        SystemEvents.UserPreferenceChanged += OnSystemPreferenceChanged;
        FormClosed += (_, _) => SystemEvents.UserPreferenceChanged -= OnSystemPreferenceChanged;

        _ = InitAsync();
    }

    async Task InitAsync()
    {
        try
        {
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(AppDataDir, "WebView2"));
            ctl = await env.CreateCoreWebView2ControllerAsync(Handle);
        }
        catch (Exception ex)
        {
            MessageBox.Show(this, "Не удалось запустить движок WebView2:\n" + ex.Message, "MD Viewer",
                MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
            return;
        }

        ctl.DefaultBackgroundColor = BgColor();
        ctl.Bounds = ClientRectangle;
        ctl.AcceleratorKeyPressed += (_, e) =>
        {
            if (e.KeyEventKind is not (CoreWebView2KeyEventKind.KeyDown or CoreWebView2KeyEventKind.SystemKeyDown)) return;
            var keys = (Keys)e.VirtualKey | ModifierKeys;
            if (!OwnKeys.Contains(keys)) return;
            e.Handled = true;
            // Диалоги и закрытие — уже после выхода из обработчика движка
            BeginInvoke(() => HandleKey(keys));
        };
        ctl.MoveFocus(CoreWebView2MoveFocusReason.Programmatic);

        var core = ctl.CoreWebView2;
        core.Settings.IsScriptEnabled = true;      // нужен только переключателю темы, остальное режет CSP
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.IsWebMessageEnabled = true;  // переключатель сообщает выбранную тему
        core.Profile.PreferredColorScheme = SchemeFor(themeMode);
        core.Settings.AreHostObjectsAllowed = false;
        core.Settings.IsStatusBarEnabled = true; // адрес ссылки при наведении

        core.AddWebResourceRequestedFilter(Origin + "*", CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += (_, e) => e.Response = Serve(env: core.Environment, e.Request.Uri);
        core.NavigationStarting += OnNavigationStarting;
        core.NewWindowRequested += (_, e) =>
        {
            e.Handled = true;
            var uri = e.Uri;
            // Переход — уже после выхода из обработчика: изнутри него движок обрывает навигацию
            // вместе с отменённым окном (страница «Не удается открыть эту страницу»)
            BeginInvoke(() => OnNewWindowRequested(uri));
        };
        core.SourceChanged += (_, _) => OnPageChanged(core.Source);
        core.WebMessageReceived += (_, e) =>
        {
            if (!e.Source.StartsWith(Origin, StringComparison.Ordinal)) return;
            try
            {
                var msg = e.TryGetWebMessageAsString();
                if (msg.StartsWith("error:", StringComparison.Ordinal)) LogError(currentFile, msg[6..]);
                else if (msg == "copy-doc") CopyDocument();
                else if (msg.StartsWith("copy:", StringComparison.Ordinal)) CopyText(msg[5..]);
                else if (msg.StartsWith("pos:", StringComparison.Ordinal)) RememberPlace(msg[4..]);
                else if (msg.StartsWith("update", StringComparison.Ordinal)) OnUpdateMessage(msg);
                else if (msg.StartsWith("toc-pin:", StringComparison.Ordinal)) SetTocPinned(msg == "toc-pin:1");
                else SetTheme(msg);
            }
            catch { }
        };

        core.Navigate(PathToUrl(firstFile));
    }

    // ---------- отдача страниц и файлов ----------

    CoreWebView2WebResourceResponse Serve(CoreWebView2Environment env, string url)
    {
        // Встроенные файлы программы (библиотека подсветки)
        if (url.StartsWith(AssetPrefix, StringComparison.Ordinal))
        {
            var name = new Uri(url).AbsolutePath[(AssetPrefix.Length - Origin.Length + 1)..];
            return Assets.TryGetValue(name, out var asset)
                ? env.CreateWebResourceResponse(new MemoryStream(asset.Value), 200, "OK",
                    "Content-Type: text/javascript; charset=utf-8\r\nCache-Control: max-age=31536000, immutable")
                : env.CreateWebResourceResponse(null, 404, "Not Found", "");
        }

        var path = UrlToPath(url);
        if (path == null || !File.Exists(path))
            return Html(env, 404, Page("Файл не найден", $"<p>Нет файла <code>{WebUtility.HtmlEncode(path ?? url)}</code></p>"));

        try
        {
            if (IsMarkdown(path))
            {
                var html = path == firstFile && firstRender.IsCompletedSuccessfully && !reloadedOnce
                    ? firstRender.Result
                    : BuildPage(path);
                reloadedOnce |= path == firstFile;
                return Html(env, 200, WithPlace(html, path));
            }

            var bytes = ReadShared(path);
            return env.CreateWebResourceResponse(new MemoryStream(bytes), 200, "OK",
                "Content-Type: " + MimeType(path) + "\r\nCache-Control: no-cache");
        }
        catch (Exception ex)
        {
            return Html(env, 500, Page("Ошибка", $"<p>{WebUtility.HtmlEncode(ex.Message)}</p>"));
        }
    }
    bool reloadedOnce;

    static CoreWebView2WebResourceResponse Html(CoreWebView2Environment env, int status, string html) =>
        env.CreateWebResourceResponse(new MemoryStream(Encoding.UTF8.GetBytes(html)), status, status == 200 ? "OK" : "Error",
            "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-cache");

    static string BuildPage(string path)
    {
        var text = Encoding.UTF8.GetString(ReadShared(path));
        if (text.Length > 0 && text[0] == '\uFEFF') text = text[1..];
        return Page(Path.GetFileName(path), Markdown.ToHtml(text, Pipeline));
    }

    static string Page(string title, string body) =>
        $"<!doctype html><html lang=\"ru\" data-theme-mode=\"{themeMode}\"{(tocPinned ? " data-toc=\"pinned\"" : "")}><head><meta charset=\"utf-8\">" +
        $"<meta http-equiv=\"Content-Security-Policy\" content=\"script-src 'nonce-{Nonce}'; object-src 'none'; base-uri 'none'\">" +
        $"<title>{WebUtility.HtmlEncode(title)}</title><style>{Css.Value}</style></head>" +
        $"<body>{ThemeToggle}<article class=\"markdown-body\">{body}</article>" +
        (body.Contains("<code class=\"language-", StringComparison.Ordinal)
            ? $"<script nonce=\"{Nonce}\" src=\"{HighlightUrl}\"></script>" : "") +
        (body.Contains("class=\"mermaid\"", StringComparison.Ordinal) || body.Contains("class=\"language-mermaid\"", StringComparison.Ordinal)
            ? $"<script nonce=\"{Nonce}\" src=\"{MermaidUrl}\"></script>" : "") +
        $"<script nonce=\"{Nonce}\">{ThemeScript}</script></body></html>";

    // Переключатель темы — как на kotov.top: 🌙 тёмная, ☀️ светлая, ⚙️ как в системе
    const string ThemeToggle =
        "<div class=\"theme-toggle\" role=\"group\" aria-label=\"Тема\">" +
        "<button type=\"button\" data-mode=\"dark\" title=\"Тёмная тема\">🌙</button>" +
        "<button type=\"button\" data-mode=\"light\" title=\"Светлая тема\">☀️</button>" +
        "<button type=\"button\" data-mode=\"system\" title=\"Как в Windows\">⚙️</button></div>" +
        // Под переключателем темы — копирование всего документа (исходный Markdown)
        "<button type=\"button\" class=\"copy-doc\" title=\"Скопировать весь документ в Markdown\">" + CopyIcon +
        "<span>Копировать</span></button>";

    const string CopyIcon =
        "<svg width=\"14\" height=\"14\" viewBox=\"0 0 24 24\" fill=\"none\" aria-hidden=\"true\">" +
        "<rect x=\"8\" y=\"8\" width=\"12\" height=\"12\" rx=\"2\" stroke=\"currentColor\" stroke-width=\"2\"/>" +
        "<path d=\"M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2\" stroke=\"currentColor\" stroke-width=\"2\"/></svg>";

    // Скрипт страницы (тема + оглавление) — встроенный ресурс page.js
    static readonly Lazy<string> ThemeScriptLazy = new(() => Resource("page.js"));
    static string ThemeScript => ThemeScriptLazy.Value;

    static byte[] ReadShared(string path)
    {
        using var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        using var ms = new MemoryStream();
        fs.CopyTo(ms);
        return ms.ToArray();
    }

    // ---------- навигация ----------

    void OnNavigationStarting(object? sender, CoreWebView2NavigationStartingEventArgs e)
    {
        if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out var uri)) return;

        if (uri.Host == Host && uri.Scheme == "https")
        {
            var path = UrlToPath(e.Uri);
            if (path != null && !IsMarkdown(path) && File.Exists(path))
            {
                e.Cancel = true; // не-markdown файл (pdf, docx…) — открываем программой по умолчанию
                OpenOutside(path);
            }
            return;
        }

        e.Cancel = true;
        if (uri.IsFile)
        {
            // файл перетащили в окно
            if (IsMarkdown(uri.LocalPath)) Core!.Navigate(PathToUrl(uri.LocalPath));
            return;
        }
        if (uri.Scheme is "http" or "https" or "mailto") OpenOutside(e.Uri);
    }

    // Ctrl+клик, клик средней кнопкой, target="_blank". Раньше любая такая ссылка уходила в браузер —
    // и ссылка на соседний .md превращалась в нерабочий https://md.local/… Теперь внутренние ссылки
    // идут обычным путём (OnNavigationStarting: .md — в этом окне, прочие файлы — своей программой),
    // в браузер — только сайты и почта.
    void OnNewWindowRequested(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)) return;
        if (uri.Host == Host && uri.Scheme == "https") Core?.Navigate(url);
        else if (uri.Scheme is "http" or "https" or "mailto") OpenOutside(url);
    }

    void OnPageChanged(string url)
    {
        var path = UrlToPath(url);
        if (path == null || !IsMarkdown(path)) return;
        currentFile = path;
        Text = Title(path);
        Watch(path);
    }

    void Watch(string path)
    {
        var dir = Path.GetDirectoryName(path);
        if (dir == null) return;
        if (watcher != null && watcher.Path == dir && watcher.Filter == Path.GetFileName(path)) return;
        watcher?.Dispose();
        try
        {
            watcher = new FileSystemWatcher(dir, Path.GetFileName(path))
            {
                NotifyFilter = NotifyFilters.LastWrite | NotifyFilters.Size | NotifyFilters.FileName,
                SynchronizingObject = this,
                EnableRaisingEvents = true,
            };
            // Редакторы часто сохраняют через «записать временный и переименовать» — ловим оба случая.
            watcher.Changed += (_, _) => ScheduleReload();
            watcher.Created += (_, _) => ScheduleReload();
            watcher.Renamed += (_, _) => ScheduleReload();
        }
        catch { watcher = null; } // сетевые и прочие экзотические пути — просто без автообновления
    }

    void ScheduleReload() { reloadTimer.Stop(); reloadTimer.Start(); }

    // ---------- клавиши ----------

    protected override bool ProcessCmdKey(ref Message msg, Keys keyData) =>
        HandleKey(keyData) || base.ProcessCmdKey(ref msg, keyData);

    static readonly HashSet<Keys> OwnKeys =
    [
        Keys.Escape, Keys.Control | Keys.W, Keys.Control | Keys.O, Keys.Control | Keys.E,
        Keys.Control | Keys.D0, Keys.Control | Keys.NumPad0,
    ];

    bool HandleKey(Keys keyData)
    {
        switch (keyData)
        {
            case Keys.Escape:
            case Keys.Control | Keys.W:
                Close();
                return true;
            case Keys.Control | Keys.O:
                var p = AskForFile(Path.GetDirectoryName(currentFile));
                if (p != null) Core?.Navigate(PathToUrl(p));
                return true;
            case Keys.Control | Keys.E:
                OpenOutside(currentFile, edit: true);
                return true;
            case Keys.Control | Keys.D0:
            case Keys.Control | Keys.NumPad0:
                if (ctl != null) ctl.ZoomFactor = 1;
                return true;
        }
        return false;
    }

    public static string? AskForFile(string? dir)
    {
        using var dlg = new OpenFileDialog
        {
            Title = "Открыть Markdown",
            Filter = "Markdown|*.md;*.markdown;*.mdown;*.mkd;*.mkdn;*.mdwn|Все файлы|*.*",
            InitialDirectory = dir ?? "",
        };
        return dlg.ShowDialog() == DialogResult.OK ? dlg.FileName : null;
    }

    static void OpenOutside(string target, bool edit = false)
    {
        try
        {
            if (edit)
                Process.Start(new ProcessStartInfo("notepad.exe", $"\"{target}\"") { UseShellExecute = true });
            else
                Process.Start(new ProcessStartInfo(target) { UseShellExecute = true });
        }
        catch { /* нет программы для такого типа — молча игнорируем */ }
    }

    // ---------- адреса ----------

    // C:\Docs\a b.md  →  https://md.local/C%3A/Docs/a%20b.md
    // \\srv\share\x.md →  https://md.local/UNC/srv/share/x.md
    static string PathToUrl(string path)
    {
        path = Path.GetFullPath(path);
        string rest = path.StartsWith(@"\\") ? "UNC\\" + path[2..] : path;
        return Origin + string.Join("/", rest.Split('\\').Select(Uri.EscapeDataString));
    }

    static string? UrlToPath(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Host != Host) return null;
        var parts = uri.AbsolutePath.TrimStart('/').Split('/').Select(Uri.UnescapeDataString).ToArray();
        if (parts.Length == 0) return null;
        var path = parts[0] == "UNC" ? @"\\" + string.Join('\\', parts[1..]) : string.Join('\\', parts);
        if (!Path.IsPathFullyQualified(path)) return null;
        try { return Path.GetFullPath(path); } catch { return null; }
    }

    static bool IsMarkdown(string path) =>
        MarkdownExt.Contains(Path.GetExtension(path), StringComparer.OrdinalIgnoreCase);

    static string MimeType(string path) => Path.GetExtension(path).ToLowerInvariant() switch
    {
        ".png" => "image/png",
        ".jpg" or ".jpeg" => "image/jpeg",
        ".gif" => "image/gif",
        ".webp" => "image/webp",
        ".svg" => "image/svg+xml",
        ".bmp" => "image/bmp",
        ".ico" => "image/x-icon",
        ".avif" => "image/avif",
        ".css" => "text/css",
        ".txt" => "text/plain; charset=utf-8",
        ".mp4" => "video/mp4",
        ".webm" => "video/webm",
        ".mp3" => "audio/mpeg",
        _ => "application/octet-stream",
    };

    // Версия в заголовке видна на любом скриншоте — сразу понятно, какая сборка у человека.
    // Номер приходит из файла VERSION через <Version> в MdViewer.csproj.
    internal static readonly string AppVersion =typeof(MainForm).Assembly.GetName().Version?.ToString(3) ?? "";

    static string Title(string path) => Path.GetFileName(path) + " — MD Viewer " + AppVersion;

    // ---------- новая версия: плашка над документом ----------
    // Страница после загрузки спрашивает "update?", окно отвечает данными для плашки (если есть что показать).
    // Кнопки плашки: update-get — скачать архив, update-notes — страница релиза,
    // update-hide — крестик (до завтра), update-skip — не напоминать про эту версию.

    void OnUpdateMessage(string msg)
    {
        switch (msg)
        {
            case "update?": _ = SendUpdateNotice(); break;
            case "update-get": OpenOutside(Updates.DownloadUrl); break;
            case "update-notes": OpenOutside(Updates.ReleaseUrl); break;
            case "update-hide": Updates.Hide(); break;
            case "update-skip": Updates.Skip(); break;
        }
    }

    async Task SendUpdateNotice()
    {
        try
        {
            var json = await Updates.NoticeAsync(AppVersion);
            if (json != null) Core?.PostWebMessageAsJson(json);
        }
        catch (Exception ex) { LogError(currentFile, "update: " + ex.Message); }
    }

    // ---------- копирование всего документа ----------

    // Исходный текст .md — в буфер обмена (из страницы его не достать: там уже HTML)
    void CopyDocument()
    {
        try
        {
            var text = Encoding.UTF8.GetString(ReadShared(currentFile));
            if (text.Length > 0 && text[0] == '﻿') text = text[1..];
            Clipboard.SetText(text.Length > 0 ? text : " ");
        }
        catch (Exception ex) { LogError(currentFile, "copy-doc: " + ex.Message); }
    }

    void CopyText(string text)
    {
        try { Clipboard.SetText(text.Length > 0 ? text : " "); }
        catch (Exception ex) { LogError(currentFile, "copy: " + ex.Message); }
    }

    // ---------- журнал ошибок страницы ----------

    internal static void LogError(string file, string message)
    {
        try
        {
            var log = Path.Combine(AppDataDir, "errors.log");
            Directory.CreateDirectory(AppDataDir);
            if (File.Exists(log) && new FileInfo(log).Length > 256 * 1024) File.Delete(log); // не разрастаться
            if (message.Length > 2000) message = message[..2000];
            File.AppendAllText(log, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss}  {Path.GetFileName(file)}  {message}{Environment.NewLine}");
        }
        catch { }
    }

    // ---------- тема ----------

    static string ThemeFile => Path.Combine(AppDataDir, "theme.txt");

    static string LoadThemeMode()
    {
        try
        {
            var m = File.ReadAllText(ThemeFile).Trim();
            if (m is "system" or "light" or "dark") return m;
        }
        catch { }
        return "system";
    }

    // ---------- закреплённое содержание ----------

    static string TocFile => Path.Combine(AppDataDir, "toc.txt");

    static bool LoadTocPinned()
    {
        try { return File.ReadAllText(TocFile).Trim() == "pinned"; }
        catch { return false; }
    }

    // Страница уже перестроилась сама; здесь только запоминаем выбор для следующих файлов
    static void SetTocPinned(bool pinned)
    {
        if (pinned == tocPinned) return;
        tocPinned = pinned;
        try { Directory.CreateDirectory(AppDataDir); File.WriteAllText(TocFile, pinned ? "pinned" : "hover"); } catch { }
    }

    static CoreWebView2PreferredColorScheme SchemeFor(string mode) => mode switch
    {
        "light" => CoreWebView2PreferredColorScheme.Light,
        "dark" => CoreWebView2PreferredColorScheme.Dark,
        _ => CoreWebView2PreferredColorScheme.Auto,
    };

    static bool EffectiveDark() => themeMode switch
    {
        "dark" => true,
        "light" => false,
        _ => IsDarkTheme(),
    };

    static Color BgColor() => EffectiveDark() ? Color.FromArgb(13, 17, 23) : Color.White;

    void SetTheme(string mode)
    {
        if (mode is not ("system" or "light" or "dark") || mode == themeMode) return;
        themeMode = mode;
        if (Core != null) Core.Profile.PreferredColorScheme = SchemeFor(mode); // страница перекрашивается сразу
        ApplyColors();
        try { Directory.CreateDirectory(AppDataDir); File.WriteAllText(ThemeFile, mode); } catch { }
    }

    void ApplyColors()
    {
        var c = BgColor();
        BackColor = c;
        if (ctl != null) ctl.DefaultBackgroundColor = c;
        ApplyTitleBar();
    }

    void OnSystemPreferenceChanged(object? sender, UserPreferenceChangedEventArgs e)
    {
        if (themeMode != "system" || e.Category != UserPreferenceCategory.General) return;
        if (IsHandleCreated) BeginInvoke(ApplyColors);
    }

    // Тёмный заголовок окна (Windows 10 20H1+ / 11)
    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

    void ApplyTitleBar()
    {
        if (!IsHandleCreated) return;
        int on = EffectiveDark() ? 1 : 0;
        if (DwmSetWindowAttribute(Handle, 20, ref on, sizeof(int)) != 0)
            DwmSetWindowAttribute(Handle, 19, ref on, sizeof(int)); // старые сборки Windows 10
        // Перерисовать рамку сразу, а не при следующей активации окна
        SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0004 | 0x0010 | 0x0020);
    }

    [DllImport("user32.dll")]
    static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);

    // ---------- окно ----------

    static bool IsDarkTheme()
    {
        try
        {
            var v = Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize",
                "AppsUseLightTheme", 1);
            return v is int i && i == 0;
        }
        catch { return false; }
    }

    // ---------- место чтения: файл открывается там, где его закрыли ----------
    // %LOCALAPPDATA%\md-viewer\positions.json: путь файла → ближайший заголовок выше
    // верха окна, отступ от него и прокрутка в пикселях (если заголовков нет).
    // Страница присылает место при прокрутке ("pos:{...}") и получает его обратно в data-pos.

    sealed record ReadingPlace(int Y, string Heading, int Offset, DateTime Seen);

    const int MaxPlaces = 300; // старые места забываем, файл остаётся маленьким
    static readonly object placesLock = new();
    static Dictionary<string, ReadingPlace>? places;
    static string PlacesFile => Path.Combine(AppDataDir, "positions.json");
    static string PlaceKey(string path) => Path.GetFullPath(path).ToLowerInvariant();

    static Dictionary<string, ReadingPlace> Places()
    {
        if (places != null) return places;
        try { places = JsonSerializer.Deserialize<Dictionary<string, ReadingPlace>>(File.ReadAllText(PlacesFile)); }
        catch { /* первый запуск или файл повреждён */ }
        return places ??= new();
    }

    static string WithPlace(string html, string path)
    {
        ReadingPlace? p;
        lock (placesLock) Places().TryGetValue(PlaceKey(path), out p);
        if (p == null) return html;
        var json = JsonSerializer.Serialize(new { y = p.Y, heading = p.Heading, offset = p.Offset });
        const string tag = "<html lang=\"ru\"";
        var i = html.IndexOf(tag, StringComparison.Ordinal);
        return i < 0 ? html : html.Insert(i + 5, $" data-pos=\"{WebUtility.HtmlEncode(json)}\"");
    }

    void RememberPlace(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            var r = doc.RootElement;
            var path = UrlToPath(r.GetProperty("url").GetString() ?? "");
            if (path == null || !IsMarkdown(path)) return;
            var y = r.GetProperty("y").GetInt32();
            var heading = r.GetProperty("heading").GetString() ?? "";
            var offset = r.GetProperty("offset").GetInt32();
            lock (placesLock)
            {
                var all = Places();
                var key = PlaceKey(path);
                if (y < 40) all.Remove(key); // в начале документа — помнить нечего
                else all[key] = new ReadingPlace(y, heading.Length > 200 ? "" : heading, offset, DateTime.UtcNow);
                foreach (var old in all.OrderByDescending(kv => kv.Value.Seen).Skip(MaxPlaces).Select(kv => kv.Key).ToList())
                    all.Remove(old);
                Directory.CreateDirectory(AppDataDir);
                File.WriteAllText(PlacesFile, JsonSerializer.Serialize(all));
            }
        }
        catch (Exception ex) { LogError(currentFile, "pos: " + ex.Message); }
    }

    static string BoundsFile => Path.Combine(AppDataDir, "window.txt");

    void LoadBounds()
    {
        var area = Screen.PrimaryScreen?.WorkingArea ?? new Rectangle(0, 0, 1280, 800);
        Size = new Size(Math.Min(1000, area.Width - 40), Math.Min(1100, area.Height - 40));
        try
        {
            var n = File.ReadAllText(BoundsFile).Split(',').Select(int.Parse).ToArray();
            var r = new Rectangle(n[0], n[1], n[2], n[3]);
            if (Screen.AllScreens.Any(s => s.WorkingArea.IntersectsWith(r)) && r.Width > 200 && r.Height > 200)
            {
                StartPosition = FormStartPosition.Manual;
                Bounds = r;
            }
            if (n.Length > 4 && n[4] == 1) WindowState = FormWindowState.Maximized;
        }
        catch { /* первый запуск */ }
    }

    void SaveBounds()
    {
        try
        {
            var r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            Directory.CreateDirectory(AppDataDir);
            File.WriteAllText(BoundsFile,
                $"{r.X},{r.Y},{r.Width},{r.Height},{(WindowState == FormWindowState.Maximized ? 1 : 0)}");
        }
        catch { }
    }
}
