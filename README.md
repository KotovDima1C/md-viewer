<p align="center">
  <img src="docs/icon.png" width="112" alt="MD Viewer">
</p>

<h1 align="center">MD Viewer</h1>

<p align="center">
<a href="https://t.me/top_1c"><img alt="1С Заметки" src="https://img.shields.io/badge/dynamic/regex?url=https%3A%2F%2Ft.me%2Ftop_1c&search=tgme_page_extra%22%3E(%5B%5Cd%20%5D%2B)%20subscribers&replace=%241&label=1%D0%A1%20%D0%97%D0%B0%D0%BC%D0%B5%D1%82%D0%BA%D0%B8&logo=telegram&color=26A5E4&style=badge"></a>
<a href="https://github.com/KotovDima1C/md-viewer/releases/latest"><img alt="Last release" src="https://img.shields.io/github/v/release/KotovDima1C/md-viewer?include_prereleases&label=last%20release&style=badge"></a>
<a href="https://github.com/KotovDima1C/md-viewer/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/KotovDima1C/md-viewer/total?style=badge"></a>
<a href="https://github.com/KotovDima1C/md-viewer/blob/main/LICENSE"><img alt="License" src="https://img.shields.io/github/license/KotovDima1C/md-viewer?style=badge"></a>
<a href="https://kotov.top"><img alt="kotov.top" src="https://img.shields.io/badge/%D1%81%D0%B0%D0%B9%D1%82-kotov.top-blueviolet?style=badge"></a>
</p>

<p align="center">
  <b>Быстрый просмотрщик Markdown для Windows и macOS — с подсветкой кода 1С как в Конфигураторе.</b><br>
  Двойной клик по <code>.md</code> — и через долю секунды перед вами оформленный документ: код, таблицы, схемы.
</p>

<p align="center">
  <a href="https://github.com/KotovDima1C/md-viewer/releases/latest/download/md-viewer-win-x64.zip"><b>⬇ Скачать для Windows</b></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/KotovDima1C/md-viewer/releases/latest/download/md-viewer-macos.zip"><b>⬇ Скачать для macOS</b></a>
  &nbsp;·&nbsp;
  <a href="https://apps.apple.com/us/app/md-viewer/id6840732106">iPhone и iPad в App Store</a>
  &nbsp;·&nbsp;
  <a href="https://kotovdima1c.github.io/md-viewer/">Страница проекта</a>
</p>

![Код 1С в MD Viewer — светлая тема, цвета Конфигуратора](docs/screenshots/code-1c-light.png)

## Код 1С — в привычных цветах

Документация, ТЗ, заметки к доработкам, ответы нейросетей — всё это сейчас в Markdown. Но код 1С в обычных просмотрщиках выглядит как серый текст. MD Viewer раскрашивает его так, как вы привыкли видеть в Конфигураторе:

- **ключевые слова и знаки** — красные: `Если`, `Тогда`, `Процедура`, `Возврат`, `=`, `;`, `(`;
- **имена** — синие: переменные, реквизиты, методы, `Сообщить`;
- **строки, числа и даты** — чёрные;
- **комментарии** — зелёные;
- **директивы и препроцессор** — коричневые: `&НаСервере`, `#Область`.

Достаточно указать язык у блока кода: ` ```bsl `, ` ```1c ` или ` ```1с `. В тёмной теме — та же схема, только приглушённая, чтобы не резала глаза:

![Код 1С — тёмная тема](docs/screenshots/code-1c-dark.png)

Кроме 1С подсвечиваются ещё около 40 языков: SQL, YAML, JSON, XML, C#, Python, JavaScript, PowerShell, bat, bash и другие.

## Открывается мгновенно

Окно с готовым документом появляется за **0,3–0,5 секунды**. Никаких вкладок, проектов и хранилищ — открыл, прочитал, закрыл по `Esc`. Тяжёлые библиотеки (подсветка, схемы) подключаются только к тем файлам, где они нужны, поэтому простые заметки открываются так же быстро, как текстовый файл.

## Схемы Mermaid прямо в тексте

Блок-схемы, диаграммы последовательности, Ганта, круговые — пишутся текстом в блоке ` ```mermaid ` и рисуются сразу. Большие схемы раскрываются на всю ширину окна в натуральную величину; если не помещаются — прокрутка и перетаскивание мышью. Масштаб — панель при наведении (`−` `100%` `+` `↔`), `Ctrl+колесо` над схемой или двойной клик.

![Схемы Mermaid](docs/screenshots/diagram-dark.png)

## И всё, что нужно для чтения

![Оглавление и светлая тема](docs/screenshots/toc-light.png)

- **Оглавление слева** — полоски по заголовкам, текущий раздел подсвечивается при прокрутке; наведите — раскроется список. Кнопка «Закрепить» (Windows) превращает список в панель-дерево слева: разделы сворачиваются стрелками, текущий раскрывается сам при прокрутке. Выбор запоминается; в узком окне панель временно снова становится полосками.
- **Три темы** — 🌙 тёмная, ☀️ светлая, ⚙️ как в системе. Наведите указатель на значок справа вверху и выберите тему щелчком или перетащите цветной кружок. Останется только значок выбранной темы. Выбор запоминается.
- **Копирование** — нажмите круглую кнопку **C** под темой, чтобы скопировать исходный Markdown. Для отдельного фрагмента кода наведите указатель на блок и нажмите **C** в его углу.
- **Автообновление** — сохранили файл в редакторе, страница обновилась сама, прокрутка на месте.
- **Место чтения** — закрыли файл и открыли снова: документ открывается там, где вы остановились.
- **Широкие таблицы** раскрываются на всю ширину окна: колонки ограничены по ширине и сужаются до допустимого минимума, дальше — горизонтальная прокрутка.
- **Таблицы, списки задач, сноски, картинки** по относительным путям; служебный YAML-блок в начале файла скрыт.
- **Ссылки** на другие `.md` открываются в том же окне (`Alt+←` — назад), сайты — в браузере. Ссылки на разделы — как на GitHub: `[Настройка](#1-настройка-окружения)` прокручивает к заголовку «1. Настройка окружения», в том числе в соседнем файле (`other.md#раздел`). Ctrl+клик и средняя кнопка работают так же.
- **Безопасно**: скрипты из `.md` не выполняются.
- **Новая версия** (Windows) — раз в сутки программа спрашивает у GitHub номер последнего релиза. Вышла новее — над документом плашка с главным из «Что нового» и кнопкой «Скачать»; крестик прячет её до завтра, «Не напоминать» — до следующей версии. Номер установленной версии — в заголовке окна. Наружу уходит только этот запрос, ничего о вас и ваших файлах.

## Установка

### Windows

1. Скачайте архив `md-viewer-<версия>-win-x64.zip` со страницы [Releases](https://github.com/KotovDima1C/md-viewer/releases/latest) и распакуйте.
2. Запустите **`setup.cmd`**. Права администратора не нужны, .NET ставить не нужно — он внутри.
3. Если `.md` по-прежнему открываются другой программой: правый клик по `.md` → «Открыть с помощью» → «Выбрать другое приложение» → «Выбрать приложение на компьютере» → `%LOCALAPPDATA%\Programs\md-viewer\md-viewer.exe` → «Всегда».

Программа не подписана сертификатом: если Windows покажет «Система Windows защитила ваш компьютер» — «Подробнее» → «Выполнить в любом случае». Нужны Windows 10 или 11 с движком Edge WebView2 (в Windows 11 он уже есть). Обновление — тот же `setup.cmd` поверх, удаление — `uninstall.cmd`.

### macOS

Нужна macOS 14 Sonoma или новее, Apple Silicon или Intel. Mac-версию написал [Павел Апарин](https://github.com/pavel-aparin).

**Одной командой в Терминале** (без предупреждений при запуске; обновление — та же команда):

```bash
curl -fsSL https://github.com/KotovDima1C/md-viewer/releases/latest/download/md-viewer-macos.zip -o /tmp/md-viewer.zip && ditto -x -k /tmp/md-viewer.zip /Applications && rm /tmp/md-viewer.zip
```

**Или вручную:**

1. Скачайте архив `md-viewer-<версия>-macos.zip` со страницы [Releases](https://github.com/KotovDima1C/md-viewer/releases/latest) и распакуйте.
2. Перетащите **MD Viewer** в «Программы».
3. Первый запуск: macOS сообщит, что не может проверить разработчика. Откройте «Системные настройки» → «Конфиденциальность и безопасность» → «Всё равно открыть». Это нужно один раз: программа не подписана сертификатом Apple.
4. Чтобы `.md` открывались двойным кликом: правый клик по файлу → «Свойства» → «Открыть в программе»: MD Viewer → «Изменить всё».

## Клавиши

На Mac вместо `Ctrl` — `⌘`, назад и вперёд — `⌘[` / `⌘]`.

| Клавиши | Действие |
|---|---|
| `Esc`, `Ctrl+W` | Закрыть |
| `Ctrl+F` | Поиск по тексту |
| `Ctrl+O` | Открыть другой файл (или перетащите файл в окно) |
| `Ctrl+E` | Открыть файл в Блокноте для правки |
| `Ctrl+колесо`, `Ctrl+=` / `Ctrl+-`, `Ctrl+0` | Масштаб страницы (над схемой — масштаб схемы) |
| `F5` | Перечитать |
| `Alt+←` / `Alt+→` | Назад / вперёд по ссылкам |
| `Ctrl+P` | Печать или PDF |

---

## Для разработчиков

Одна программа для нескольких систем: общее веб-ядро и тонкая оболочка под каждую платформу.

| Где | Что |
|---|---|
| `VERSION` | Номер версии, один на все платформы |
| `core/controls.js`, `core/controls.css` | Общий переключатель темы и кнопки копирования для Windows и macOS |
| `core/vendor/` | Общие библиотеки страницы: highlight.js (ядро + 1c, powershell, dos, dockerfile), темы GitHub, Mermaid, markdown-it — с лицензиями |
| `apps/windows/` | Windows: C# / .NET 9, WinForms, WebView2, [Markdig](https://github.com/xoofx/markdig) |
| `apps/windows/MainForm.cs` | Окно, рендер Markdown, отдача файлов движку, навигация, автообновление, темы, место чтения |
| `apps/windows/page.js`, `style.css` | Скрипт и оформление страницы: подсветка и раскраска 1С, схемы, оглавление |
| `apps/windows/setup.ps1`, `install.ps1`, `uninstall.ps1`, `release.ps1` | Установка готовых файлов / сборка и установка / удаление / архив релиза |
| `apps/apple/` | macOS: Swift, AppKit, WebKit, markdown-it. `Package.swift` + `build.sh` собирают `MD Viewer.app` |
| `apps/apple/macOS/` | Окно, меню, файлы, ссылки, место чтения |
| `apps/apple/Web/` | Страница для WebKit: `reader.js`, `preview.js`, стили |
| `.github/workflows/macos.yml` | Сборка Mac-версии на GitHub: вручную (архив во вкладке Artifacts) и при публикации релиза |
| `tools/make_icon.py` | Иконка из одного исходника: `.ico` для Windows, `.icns` для Mac, `docs/icon.png` |
| `tools/og/` | Баннер превью ссылки `docs/og.png` |
| `docs/` | Сайт проекта на GitHub Pages |
| `samples/` | Файлы для проверки; `samples/local/` — для закрытых тестов, в git не попадает |

**Windows.** Сборка и установка из исходников (нужен .NET SDK 9):

```powershell
powershell -ExecutionPolicy Bypass -File .\apps\windows\install.ps1
```

Архив релиза — `apps/windows/release.ps1` (самодостаточная сборка в `dist/`).

**macOS.** На Mac со Swift 5.9+ (Xcode 15+): `bash apps/apple/build.sh` → `dist/md-viewer-<версия>-macos.zip`. Без Mac — GitHub: Actions → macOS → Run workflow.

**Релиз.** Поднять номер в `VERSION`, собрать Windows-архив, создать релиз с двумя Windows-архивами (`md-viewer-<версия>-win-x64.zip` и `md-viewer-win-x64.zip`). Mac-архивы GitHub соберёт и приложит сам. На архивы без версии в имени ведут постоянные ссылки `releases/latest/download/…` — с сайта и из README.

Подсказка о новой версии берёт из описания релиза пункты раздела `## Что нового` (до 5 штук) — держите этот заголовок в описании каждого релиза.

Настройки (окно, тема, закреплённое содержание в `toc.txt`, место чтения в `positions.json`, проверка версии в `update.json`), кэш движка и журнал ошибок скриптов страницы (`errors.log`) в Windows — в `%LOCALAPPDATA%\md-viewer\`.

Скрипты из `.md` не выполняются: в Windows их блокирует политика CSP (работают только встроенные скрипты программы, помеченные случайным ключом), в macOS HTML внутри Markdown выключен, а страница открыта со строгой CSP.

## Лицензия

MD Viewer распространяется по лицензии [MIT](LICENSE): пользуйтесь, меняйте и распространяйте свободно, сохраняя упоминание автора.

Внутри используются highlight.js (BSD-3-Clause), Mermaid (MIT), Markdig (BSD-2-Clause), WebView2 SDK (BSD-3-Clause), .NET (MIT) и markdown-it (MIT, Mac-версия) — их лицензии собраны в [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt) и лежат рядом с программой после установки.
