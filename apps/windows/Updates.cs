using System.Text.Json;
using Markdig;

namespace MdViewer;

/// <summary>
/// Подсказка о новой версии. Не чаще раза в сутки спрашиваем у GitHub последний релиз
/// (один запрос ~10 КБ, в фоне, уже после того как документ показан). Ответ запоминаем в
/// %LOCALAPPDATA%\md-viewer\update.json — там же «скрыто до» и «не напоминать про версию».
/// Наружу уходит только сам запрос: никаких данных о пользователе и его файлах.
/// Нет сети или GitHub не ответил — молча пропускаем, попробуем при следующем запуске.
/// </summary>
static class Updates
{
    const string Repo = "KotovDima1C/md-viewer";
    const string ApiUrl = "https://api.github.com/repos/" + Repo + "/releases/latest";
    public const string ReleaseUrl = "https://github.com/" + Repo + "/releases/latest";
    public const string DownloadUrl = ReleaseUrl + "/download/md-viewer-win-x64.zip";

    static readonly TimeSpan CheckEvery = TimeSpan.FromDays(1);
    static readonly TimeSpan HideFor = TimeSpan.FromDays(1); // крестик — «не сегодня»
    const int MaxNotes = 5;                                  // пунктов «Что нового» на плашке

    sealed class State
    {
        public DateTime Checked { get; set; }      // когда последний раз спрашивали GitHub (UTC)
        public string Latest { get; set; } = "";   // номер последнего релиза, например 0.7.3
        public string Notes { get; set; } = "";    // пункты раздела «Что нового» (Markdown)
        public string Skipped { get; set; } = "";  // «Не напоминать про» эту версию
        public DateTime HiddenUntil { get; set; }  // крестик: не показывать до (UTC)
    }

    static readonly object gate = new();
    static Task? fetch;
    static string StateFile => Path.Combine(MainForm.AppDataDir, "update.json");

    // Файл общий для всех открытых окон (каждое — свой процесс), поэтому перечитываем его каждый раз
    static State Load()
    {
        try { return JsonSerializer.Deserialize<State>(File.ReadAllText(StateFile)) ?? new(); }
        catch { return new(); }
    }

    static void Save(State s)
    {
        try
        {
            Directory.CreateDirectory(MainForm.AppDataDir);
            File.WriteAllText(StateFile, JsonSerializer.Serialize(s));
        }
        catch { }
    }

    /// <summary>Данные для плашки (JSON) или null, если показывать нечего.</summary>
    public static async Task<string?> NoticeAsync(string current)
    {
        lock (gate) fetch ??= Task.Run(FetchIfDue);
        await fetch;
        State s;
        lock (gate) s = Load();
        if (!Version.TryParse(s.Latest, out var latest) || !Version.TryParse(current, out var mine)) return null;
        if (latest <= mine || s.Latest == s.Skipped || DateTime.UtcNow < s.HiddenUntil) return null;
        return JsonSerializer.Serialize(new { type = "update", version = s.Latest, current, notes = NotesHtml(s.Notes) });
    }

    public static void Hide() => Change(s => s.HiddenUntil = DateTime.UtcNow + HideFor);
    public static void Skip() => Change(s => s.Skipped = s.Latest);

    static void Change(Action<State> edit)
    {
        lock (gate) { var s = Load(); edit(s); Save(s); }
    }

    static async Task FetchIfDue()
    {
        State s;
        lock (gate) s = Load();
        var now = DateTime.UtcNow;
        if (s.Checked <= now && now - s.Checked < CheckEvery) return;
        try
        {
            using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(10) };
            http.DefaultRequestHeaders.UserAgent.ParseAdd("md-viewer/" + MainForm.AppVersion); // GitHub требует User-Agent
            http.DefaultRequestHeaders.Accept.ParseAdd("application/vnd.github+json");
            using var doc = JsonDocument.Parse(await http.GetStringAsync(ApiUrl));
            var r = doc.RootElement;
            var tag = r.GetProperty("tag_name").GetString() ?? "";
            var body = r.TryGetProperty("body", out var b) ? b.GetString() ?? "" : "";
            Change(st =>
            {
                st.Checked = DateTime.UtcNow;
                st.Latest = tag.TrimStart('v', 'V');
                st.Notes = WhatsNew(body);
            });
        }
        catch { /* нет сети, прокси, лимит GitHub — не страшно, спросим в другой раз */ }
    }

    // Из описания релиза берём только пункты раздела «## Что нового» (инструкции по установке не нужны)
    static string WhatsNew(string body)
    {
        var items = new List<string>();
        bool inside = false;
        foreach (var raw in body.Replace("\r", "").Split('\n'))
        {
            var line = raw.TrimEnd();
            if (line.StartsWith("## ", StringComparison.Ordinal))
            {
                if (inside) break;
                inside = line[3..].Trim().StartsWith("Что нового", StringComparison.OrdinalIgnoreCase);
                continue;
            }
            if (!inside) continue;
            if (line.StartsWith("- ", StringComparison.Ordinal) || line.StartsWith("* ", StringComparison.Ordinal))
            {
                if (items.Count == MaxNotes) break;
                items.Add(line);
            }
            else if (items.Count > 0 && line.StartsWith("  ", StringComparison.Ordinal) && !line.TrimStart().StartsWith('-'))
                items[^1] += " " + line.Trim(); // продолжение пункта на следующей строке
            else if (items.Count > 0 && line.Length > 0)
                break; // пункты кончились, дальше обычный текст
        }
        return string.Join("\n", items);
    }

    // HTML внутри описания релиза не пропускаем — только обычная разметка Markdown
    static readonly MarkdownPipeline NotesPipeline = new MarkdownPipelineBuilder().DisableHtml().Build();

    static string NotesHtml(string notes) => notes.Length == 0 ? "" : Markdown.ToHtml(notes, NotesPipeline);
}
