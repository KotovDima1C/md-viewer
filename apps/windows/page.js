// Единственный скрипт страницы. Встраивается с nonce; скрипты из самого .md режет CSP.
(function () {
  var root = document.documentElement;

  // Ошибки скриптов страницы — в журнал программы (%LOCALAPPDATA%\md-viewer\errors.log)
  function report(msg) { try { chrome.webview.postMessage('error:' + msg); } catch (e) { } }
  window.addEventListener('error', function (e) {
    report(e.message + ' @ ' + (e.filename || '').split('/').pop() + ':' + e.lineno + ':' + e.colno);
  });
  window.addEventListener('unhandledrejection', function (e) {
    report('promise: ' + ((e.reason && (e.reason.stack || e.reason.message)) || e.reason));
  });
  window.addEventListener('securitypolicyviolation', function (e) {
    report('CSP: ' + e.violatedDirective + ' ' + e.blockedURI + ' ' + (e.sourceFile || '').split('/').pop() + ':' + e.lineNumber);
  });

  // ---------- Переключатель темы: 🌙 ☀️ ⚙️ ----------
  document.querySelectorAll('.theme-toggle button').forEach(function (b) {
    b.addEventListener('click', function () {
      var mode = b.getAttribute('data-mode');
      root.setAttribute('data-theme-mode', mode);
      chrome.webview.postMessage(mode); // окно меняет тему движка, заголовок и запоминает выбор
    });
  });

  // ---------- Диаграммы Mermaid (mermaid.js подключается, только если есть ```mermaid) ----------
  // Markdig сам превращает ```mermaid в <div class="mermaid">; на всякий случай берём и code.language-mermaid.
  // window.mermaid проверяем на initialize: заголовок с id="mermaid" тоже виден как window.mermaid.
  var M = window.mermaid && typeof window.mermaid.initialize === 'function' ? window.mermaid : null;
  if (M) {
    var diagrams = [];
    document.querySelectorAll('.markdown-body .mermaid, pre > code.language-mermaid').forEach(function (el) {
      var host = el.tagName === 'CODE' ? el.parentNode : el;
      var box = document.createElement('div');
      box.className = 'mermaid-box';
      diagrams.push({ box: box, src: el.textContent });
      host.replaceWith(box);
    });
    var darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
    var seq = 0;
    // Своя палитра вместо стандартных тем: насыщенные цвета средней яркости читаются на обоих фонах
    var PALETTE = ['#4f8ef7', '#e5487a', '#22b8a0', '#f5a524', '#9b6cf2', '#ef6f4b',
      '#3fb6e0', '#7cb342', '#d45fbf', '#c9a227', '#5c7cfa', '#e86a92'];
    var themeVars = function (dark) {
      var ui = dark
        ? { bg: '#0d1117', fg: '#e6edf3', muted: '#9198a1', node: '#1b2433', border: '#4b5a70', soft: '#151b23', alt: '#0d1117', grid: '#30363d', note: '#2a2414' }
        : { bg: '#ffffff', fg: '#1f2328', muted: '#59636e', node: '#eef3fb', border: '#8aa1c1', soft: '#f6f8fa', alt: '#ffffff', grid: '#d1d9e0', note: '#fff8e1' };
      var v = {
        darkMode: dark, background: ui.bg, fontSize: '15px',
        // блок-схемы, последовательности, классы, состояния
        primaryColor: ui.node, primaryBorderColor: ui.border, primaryTextColor: ui.fg,
        secondaryColor: dark ? '#2a1b2e' : '#fbeef3', secondaryBorderColor: '#e5487a', secondaryTextColor: ui.fg,
        tertiaryColor: ui.soft, tertiaryBorderColor: ui.grid, tertiaryTextColor: ui.fg,
        lineColor: ui.muted, textColor: ui.fg, mainBkg: ui.node, nodeBorder: ui.border,
        clusterBkg: ui.soft, clusterBorder: ui.grid, edgeLabelBackground: ui.bg,
        actorBkg: ui.node, actorBorder: ui.border, actorTextColor: ui.fg, actorLineColor: ui.grid,
        signalColor: ui.fg, signalTextColor: ui.fg, labelBoxBkgColor: ui.node, labelBoxBorderColor: ui.border,
        labelTextColor: ui.fg, loopTextColor: ui.fg, noteBkgColor: ui.note, noteBorderColor: '#f5a524', noteTextColor: ui.fg,
        activationBkgColor: ui.soft, activationBorderColor: ui.border,
        // круговая
        pieStrokeColor: ui.bg, pieStrokeWidth: '2px', pieOuterStrokeColor: ui.grid, pieOuterStrokeWidth: '1px',
        pieOpacity: '1', pieTitleTextColor: ui.fg, pieTitleTextSize: '20px',
        pieSectionTextColor: '#ffffff', pieSectionTextSize: '15px', pieLegendTextColor: ui.fg, pieLegendTextSize: '15px',
        // Ганта: обычные задачи синие, готовые бирюзовые, текущие ягодные, критичные оранжевые
        sectionBkgColor: ui.soft, sectionBkgColor2: ui.soft, altSectionBkgColor: ui.alt, gridColor: ui.grid,
        taskBkgColor: '#4f8ef7', taskBorderColor: '#3b78e0', taskTextColor: '#ffffff', taskTextLightColor: '#ffffff',
        taskTextDarkColor: '#ffffff', taskTextOutsideColor: ui.fg, taskTextClickableColor: ui.fg,
        doneTaskBkgColor: '#22b8a0', doneTaskBorderColor: '#1a9985',
        activeTaskBkgColor: '#e5487a', activeTaskBorderColor: '#cc3366',
        critBkgColor: '#ef6f4b', critBorderColor: '#d9572f',
        todayLineColor: '#f5a524', titleColor: ui.fg, sectionTextColor: ui.fg,
      };
      PALETTE.forEach(function (c, i) { v['pie' + (i + 1)] = c; v['cScale' + i] = c; });
      return v;
    };
    var renderDiagrams = function () {
      M.initialize({
        startOnLoad: false,
        securityLevel: 'strict', // без HTML и обработчиков кликов из файла
        theme: 'base',
        themeVariables: themeVars(darkQuery.matches),
        fontFamily: '"Segoe UI Variable Text", "Segoe UI", sans-serif',
        gantt: { fontSize: 14, sectionFontSize: 14, barHeight: 28, barGap: 6, topPadding: 56, leftPadding: 120, gridLineStartPadding: 40, axisFormat: '%d.%m' },
      });
      diagrams.forEach(function (d) {
        var id = 'mmd-' + (++seq);
        M.render(id, d.src).then(function (r) {
          d.box.classList.remove('mermaid-error');
          mountDiagram(d, r.svg);
          window.dispatchEvent(new Event('resize')); // высота страницы поменялась — пересчитать оглавление
        }).catch(function (e) {
          var junk = document.getElementById('d' + id); // mermaid оставляет черновик при ошибке
          if (junk) junk.remove();
          d.svg = null;
          d.box.classList.add('mermaid-error');
          d.box.textContent = 'Ошибка в диаграмме Mermaid: ' + ((e && e.message) || e);
          var pre = document.createElement('pre');
          pre.textContent = d.src;
          d.box.appendChild(pre);
        });
      });
    };
    // Диаграмма показывается в натуральную величину (scale = 1), блок занимает всю ширину окна,
    // а если и её мало — прокрутка. Масштаб: кнопки, Ctrl+колесо над диаграммой, двойной клик.
    var MIN = 0.2, MAX = 4;
    var mountDiagram = function (d, svgText) {
      d.box.innerHTML =
        '<div class="mmd-tools">' +
        '<button type="button" data-z="out" title="Уменьшить (Ctrl+колесо)">−</button>' +
        '<button type="button" data-z="one" class="mmd-pct" title="Натуральный размер">100%</button>' +
        '<button type="button" data-z="in" title="Увеличить (Ctrl+колесо)">+</button>' +
        '<button type="button" data-z="fit" title="Вписать по ширине">↔</button></div>' +
        '<div class="mmd-scroll">' + svgText + '</div>';
      var scroller = d.box.querySelector('.mmd-scroll');
      var svg = scroller.querySelector('svg');
      var vb = svg.viewBox && svg.viewBox.baseVal;
      d.w = vb && vb.width ? vb.width : svg.getBoundingClientRect().width;
      d.h = vb && vb.height ? vb.height : svg.getBoundingClientRect().height;
      svg.removeAttribute('width');
      svg.removeAttribute('height');
      svg.style.maxWidth = 'none';
      d.svg = svg;
      d.scroller = scroller;
      applyScale(d, d.scale || 1);
      if (d.wired) return;     // после смены темы обработчики уже висят на блоке
      d.wired = true;
      d.box.addEventListener('click', function (e) {
        var b = e.target.closest('.mmd-tools button');
        if (!b) return;
        var z = b.getAttribute('data-z');
        if (z === 'in') zoomAt(d, d.scale * 1.25);
        else if (z === 'out') zoomAt(d, d.scale / 1.25);
        else if (z === 'one') zoomAt(d, 1);
        else fit(d);
      });
      d.box.addEventListener('dblclick', function (e) {
        if (e.target.closest('.mmd-tools')) return;
        if (Math.abs(d.scale - 1) < 0.01) fit(d); else zoomAt(d, 1, e.clientX);
      });
      d.box.addEventListener('wheel', function (e) {
        if (!e.ctrlKey) return;      // обычное колесо — прокрутка страницы
        e.preventDefault();          // Ctrl+колесо над диаграммой масштабирует её, а не страницу
        zoomAt(d, d.scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX);
      }, { passive: false });
      // Перетаскивание мышью: по горизонтали двигает диаграмму, по вертикали — страницу
      var drag = null;
      d.box.addEventListener('pointerdown', function (e) {
        if (e.button !== 0 || e.target.closest('.mmd-tools')) return;
        drag = { x: e.clientX, y: e.clientY, sl: d.scroller.scrollLeft, sy: window.scrollY, moved: false };
        d.box.setPointerCapture(e.pointerId);
      });
      d.box.addEventListener('pointermove', function (e) {
        if (!drag) return;
        var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
        drag.moved = true;
        d.box.classList.add('mmd-dragging');
        d.scroller.scrollLeft = drag.sl - dx;
        window.scrollTo(window.scrollX, drag.sy - dy);
      });
      var stop = function () { drag = null; d.box.classList.remove('mmd-dragging'); };
      d.box.addEventListener('pointerup', stop);
      d.box.addEventListener('pointercancel', stop);
    };
    var applyScale = function (d, s) {
      d.scale = Math.min(MAX, Math.max(MIN, s));
      d.svg.style.width = Math.round(d.w * d.scale) + 'px';
      d.svg.style.height = Math.round(d.h * d.scale) + 'px';
      d.box.querySelector('.mmd-pct').textContent = Math.round(d.scale * 100) + '%';
      d.box.classList.toggle('mmd-wide', d.w * d.scale > d.scroller.clientWidth + 1);
    };
    var zoomAt = function (d, s, clientX) {
      // Точка под курсором (или центр) остаётся на месте
      var rect = d.scroller.getBoundingClientRect();
      var x = clientX === undefined ? rect.width / 2 : clientX - rect.left;
      var old = d.scale, contentX = d.scroller.scrollLeft + x;
      applyScale(d, s);
      d.scroller.scrollLeft = contentX * (d.scale / old) - x;
      window.dispatchEvent(new Event('resize'));
    };
    var fit = function (d) {
      zoomAt(d, Math.min(2, (d.scroller.clientWidth - 8) / d.w));
    };
    window.addEventListener('resize', function () {
      diagrams.forEach(function (d) { if (d.svg) applyScale(d, d.scale); });
    });

    renderDiagrams();
    darkQuery.addEventListener('change', renderDiagrams); // сменили тему — перерисовать в новых цветах
  }

  // ---------- Подсветка синтаксиса (highlight.js подключается, только если есть код с языком) ----------
  if (window.hljs) {
    // Частые названия языков из .md, которых нет в highlight.js как псевдонимов
    hljs.registerAliases(['bsl', 'os', '1с', 'onec'], { languageName: '1c' });
    hljs.registerAliases(['ps', 'ps1', 'pwsh'], { languageName: 'powershell' });
    hljs.registerAliases(['bat', 'cmd'], { languageName: 'dos' });
    hljs.configure({ ignoreUnescapedHTML: true });
    document.querySelectorAll('pre code[class*="language-"]').forEach(function (el) {
      var m = /language-(\S+)/.exec(el.className);
      var lang = m && hljs.getLanguage(m[1]);
      if (!lang) return; // неизвестный язык — оставить как есть
      try {
        hljs.highlightElement(el);
        if (/^1C/i.test(lang.name || '')) { // 1С — раскраска как в Конфигураторе
          el.parentNode.classList.add('code-1c');
          mark1c(el);
        }
      } catch (e) { }
    });
  }

  // Доразметка 1С поверх highlight.js: слова объявлений — ключевые, знаки и скобки — операторы
  // (в Конфигураторе и те и другие красные). Строки, комментарии и директивы не трогаем.
  function mark1c(code) {
    var L = '0-9A-Za-zА-Яа-яЁё_';
    var re = new RegExp('(^|[^' + L + '])(Процедура|Функция|КонецПроцедуры|КонецФункции|Экспорт|Перем|Знач|Асинх|Ждать)(?![' + L + '])' +
      '|([=+\\-*/<>;(),.?\\[\\]%:])', 'gi');
    var walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT), nodes = [];
    while (walker.nextNode()) {
      var n = walker.currentNode;
      if (n.parentNode.closest('.hljs-string, .hljs-comment, .hljs-meta, .hljs-keyword, .hljs-number')) continue;
      re.lastIndex = 0;
      if (re.test(n.nodeValue)) nodes.push(n);
    }
    nodes.forEach(function (n) {
      var s = n.nodeValue, frag = document.createDocumentFragment(), last = 0, m;
      re.lastIndex = 0;
      while ((m = re.exec(s))) {
        var word = m[2] || m[3], start = m.index + (m[2] ? m[1].length : 0);
        frag.appendChild(document.createTextNode(s.slice(last, start)));
        var span = document.createElement('span');
        span.className = m[2] ? 'hljs-keyword' : 'op';
        span.textContent = word;
        frag.appendChild(span);
        last = start + word.length;
      }
      frag.appendChild(document.createTextNode(s.slice(last)));
      n.parentNode.replaceChild(frag, n);
    });
  }

  // ---------- Копирование: у каждого блока кода и весь документ ----------
  // Буфер обмена заполняет окно программы — так надёжнее, чем разрешения буфера в браузере.
  var COPY_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
    '<rect x="8" y="8" width="12" height="12" rx="2" stroke="currentColor" stroke-width="2"/>' +
    '<path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" stroke="currentColor" stroke-width="2"/></svg>';
  var flashCopied = function (btn) {
    var label = btn.querySelector('span');
    if (!label) return;
    if (!btn.dataset.label) btn.dataset.label = label.textContent;
    label.textContent = 'Скопировано';
    btn.classList.add('copied');
    clearTimeout(btn._t);
    btn._t = setTimeout(function () { label.textContent = btn.dataset.label; btn.classList.remove('copied'); }, 1400);
  };
  document.querySelectorAll('.markdown-body pre > code').forEach(function (code) {
    var pre = code.parentNode;
    var box = document.createElement('div');
    box.className = 'code-box';
    pre.parentNode.insertBefore(box, pre);
    box.appendChild(pre);
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'copy-code';
    btn.title = 'Скопировать код';
    btn.innerHTML = COPY_ICON + '<span>Копировать</span>';
    btn.addEventListener('click', function () {
      try { chrome.webview.postMessage('copy:' + code.textContent.replace(/\n$/, '')); } catch (e) { }
      flashCopied(btn);
    });
    box.appendChild(btn);
  });
  var copyDoc = document.querySelector('.copy-doc');
  if (copyDoc) copyDoc.addEventListener('click', function () {
    try { chrome.webview.postMessage('copy-doc'); } catch (e) { }
    flashCopied(copyDoc);
  });

  // ---------- Широкие таблицы ----------
  // Каждая таблица — в обёртке с прокруткой; содержимое ячеек — в .cell с потолком ширины
  // (у таблиц max-width на самих ячейках не работает). Если таблице с такими колонками тесно
  // в колонке текста — обёртка раскрывается на всю ширину окна; там браузер сам сузит колонки
  // до допустимого минимума, а дальше включится прокрутка.
  var tableWraps = [];
  document.querySelectorAll('.markdown-body table').forEach(function (t) {
    t.querySelectorAll('th, td').forEach(function (c) {
      var inner = document.createElement('div');
      var text = c.textContent.trim();
      inner.className = text.length > 40 ? 'cell cell-long' : 'cell';
      // Число (в том числе «1 240», «3 972,7», «-5%») — без переноса и по правому краю, как в отчётах
      if (c.tagName === 'TD' && /^[-+−]?[\d\s  ]+([.,]\d+)?\s?%?$/.test(text) && /\d/.test(text)) c.classList.add('num');
      while (c.firstChild) inner.appendChild(c.firstChild);
      c.appendChild(inner);
    });
    var wrap = document.createElement('div');
    wrap.className = 'table-wrap';
    t.parentNode.insertBefore(wrap, t);
    wrap.appendChild(t);
    tableWraps.push(wrap);
  });
  var layoutTables = function () {
    var article = document.querySelector('.markdown-body');
    if (!article) return;
    var column = article.clientWidth;
    tableWraps.forEach(function (w) {
      var t = w.firstChild;
      t.style.width = 'max-content';           // естественная ширина с учётом потолков колонок
      var natural = t.offsetWidth;
      t.style.width = '';
      w.classList.toggle('table-wide', natural > column + 1);
      w.classList.toggle('table-compact', natural < column / 2); // совсем узкую не растягиваем — пустота посередине
    });  };
  if (tableWraps.length) {
    layoutTables();
    var tablesPending = false;
    window.addEventListener('resize', function () {
      if (tablesPending) return;
      tablesPending = true;
      requestAnimationFrame(function () { tablesPending = false; layoutTables(); });
    });
  }

  // ---------- Оглавление и переключатель темы поверх широкой схемы — полупрозрачные ----------
  var overlapPending = false;
  var checkOverlap = function () {
    overlapPending = false;
    var boxes = document.querySelectorAll('.mermaid-box:not(.mermaid-error), .table-wrap.table-wide');
    [document.querySelector('.theme-toggle'), document.querySelector('.copy-doc'), document.querySelector('.toc')].forEach(function (f) {
      if (!f) return;
      var r = f.getBoundingClientRect(), over = false;
      for (var i = 0; i < boxes.length && !over; i++) {
        var b = boxes[i].getBoundingClientRect();
        over = b.top < r.bottom && b.bottom > r.top && b.left < r.right && b.right > r.left;
      }
      f.classList.toggle('over-diagram', over);
    });
  };
  var scheduleOverlap = function () {
    if (overlapPending || !document.querySelector('.mermaid-box, .table-wrap.table-wide')) return;
    overlapPending = true;
    requestAnimationFrame(checkOverlap);
  };
  window.addEventListener('scroll', scheduleOverlap, { passive: true });
  window.addEventListener('resize', scheduleOverlap); // в том числе после отрисовки схем

  // ---------- Место чтения: закрыл файл, открыл снова — на том же месте ----------
  // Запоминаем ближайший заголовок выше верха окна и отступ от него: схемы и таблицы
  // дорисовываются не сразу, и «голая» прокрутка в пикселях уехала бы. Программа хранит
  // место в %LOCALAPPDATA%\md-viewer\positions.json и отдаёт его странице в data-pos.
  (function () {
    var allHeads = document.querySelectorAll('.markdown-body h1[id], .markdown-body h2[id], .markdown-body h3[id], .markdown-body h4[id]');
    var place = function () {
      var y = window.scrollY, heading = '', offset = 0;
      for (var i = 0; i < allHeads.length; i++) {
        var t = allHeads[i].getBoundingClientRect().top;
        if (t <= 1) { heading = allHeads[i].id; offset = t; } else break;
      }
      return { url: location.href.split('#')[0], y: Math.round(y), heading: heading, offset: Math.round(offset) };
    };
    var send = function () {
      try { window.chrome.webview.postMessage('pos:' + JSON.stringify(place())); } catch (e) { }
    };

    // Вернуть на место: не при обновлении страницы и не при переходе назад/вперёд
    // (там браузер сам помнит прокрутку), не при переходе по ссылке на раздел (#якорь).
    var nav = (performance.getEntriesByType && performance.getEntriesByType('navigation')[0]) || {};
    var saved = null;
    try { saved = JSON.parse(root.getAttribute('data-pos') || 'null'); } catch (e) { }
    if (saved && !location.hash && nav.type !== 'reload' && nav.type !== 'back_forward') {
      var touched = false;
      var restore = function () {
        if (touched) return;
        var h = saved.heading && document.getElementById(saved.heading);
        var y = h ? h.getBoundingClientRect().top + window.scrollY - saved.offset : saved.y;
        window.scrollTo(0, Math.max(0, y));
      };
      restore();
      // Схемы Mermaid и подсветка дорисовываются позже и сдвигают текст — поправляем,
      // пока человек сам не начал листать
      [150, 500, 1200, 2500].forEach(function (ms) { setTimeout(restore, ms); });
      ['wheel', 'keydown', 'pointerdown', 'touchstart'].forEach(function (ev) {
        window.addEventListener(ev, function () { touched = true; }, { passive: true, once: true });
      });
    }

    var timer = 0;
    window.addEventListener('scroll', function () {
      clearTimeout(timer);
      timer = setTimeout(send, 600);
    }, { passive: true });
    window.addEventListener('pagehide', function () { clearTimeout(timer); send(); });
  })();

  // ---------- Новая версия: плашка над документом ----------
  // Страница спрашивает окно ("update?"), окно раз в сутки сверяется с GitHub и, если вышла
  // версия новее, присылает { type: 'update', version, current, notes } — notes уже HTML.
  (function () {
    var wv = window.chrome && window.chrome.webview;
    if (!wv) return;
    wv.addEventListener('message', function (e) {
      var d = e.data;
      if (!d || d.type !== 'update' || document.querySelector('.update-note')) return;
      var article = document.querySelector('.markdown-body');
      if (!article) return;
      var box = document.createElement('aside');
      box.className = 'update-note';
      box.setAttribute('aria-label', 'Новая версия');
      box.innerHTML =
        '<div class="un-head"><span class="un-title"></span><span class="un-mine"></span>' +
        '<button type="button" class="un-close" data-act="hide" title="Скрыть до завтра" aria-label="Скрыть до завтра">×</button></div>' +
        (d.notes ? '<div class="un-notes">' + d.notes + '</div>' : '') +
        '<div class="un-actions">' +
        '<button type="button" class="un-main" data-act="get" title="Архив для Windows: распакуйте и запустите setup.cmd">Скачать</button>' +
        '<button type="button" data-act="notes">Что нового целиком</button>' +
        '<button type="button" data-act="skip"></button></div>';
      box.querySelector('.un-title').textContent = 'Вышла MD Viewer ' + d.version;
      box.querySelector('.un-mine').textContent = '· у вас ' + d.current;
      box.querySelector('[data-act="skip"]').textContent = 'Не напоминать про ' + d.version;

      // Плашка встаёт над текстом; если человек уже читает середину — текст не должен прыгнуть
      var shift = function (change) {
        var y = window.scrollY, h = root.scrollHeight;
        change();
        if (y > 0) window.scrollTo(0, Math.max(0, y + root.scrollHeight - h));
        window.dispatchEvent(new Event('resize'));
      };
      box.addEventListener('click', function (ev) {
        var b = ev.target.closest('button[data-act]');
        if (!b) return;
        var act = b.getAttribute('data-act');
        wv.postMessage('update-' + act);
        if (act === 'hide' || act === 'skip') shift(function () { box.remove(); });
      });
      shift(function () { article.parentNode.insertBefore(box, article); });
    });
    wv.postMessage('update?');
  })();

  // ---------- Содержание: полоски слева, при наведении — карточка; можно закрепить панелью ----------
  // Кнопка «Закрепить» в шапке карточки превращает её в панель-дерево слева: у разделов с
  // подразделами стрелки ▾/▸, текущий раздел сам раскрывается при прокрутке. Выбор хранит программа
  // (%LOCALAPPDATA%\md-viewer\toc.txt) и сразу отдаёт его в <html data-toc="pinned"> — текст не прыгает.
  // В узком окне закреплённая панель временно снова становится полосками (это делают стили).
  var heads = Array.prototype.filter.call(
    document.querySelectorAll('.markdown-body h1, .markdown-body h2, .markdown-body h3, .markdown-body h4'),
    function (h) { return h.id && h.textContent.trim(); });
  if (heads.length < 2) { root.removeAttribute('data-toc'); return; } // содержанию нечего показывать — без отступа

  var top = Math.min.apply(null, heads.map(function (h) { return +h.tagName.charAt(1); }));
  var levels = heads.map(function (h) { return +h.tagName.charAt(1) - top; }); // 0 — верхний уровень документа
  var toc = document.createElement('nav');
  toc.className = 'toc';
  toc.setAttribute('aria-label', 'Содержание');
  var rail = document.createElement('div');
  rail.className = 'toc-rail';
  var panel = document.createElement('div');
  panel.className = 'toc-panel';

  var PIN_ICON = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
    '<path d="M15 4.5 19.5 9l-3 1.5-3.5 3.5.5 4-1.5 1.5-4-4L4 19.5M8 15l-4-4 1.5-1.5 4 .5L13 6.5 14.5 3.5" ' +
    'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var head = document.createElement('div');
  head.className = 'toc-head';
  head.innerHTML = '<span>Содержание</span><button type="button" class="toc-pin">' + PIN_ICON + '<span></span></button>';
  panel.appendChild(head);
  var pinBtn = head.querySelector('.toc-pin');
  var isPinned = function () { return root.getAttribute('data-toc') === 'pinned'; };
  var showPin = function () {
    var on = isPinned();
    pinBtn.lastChild.textContent = on ? 'Открепить' : 'Закрепить';
    pinBtn.title = on ? 'Вернуть полоски: содержание по наведению' : 'Держать содержание открытым панелью слева';
    pinBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
  };
  showPin();
  pinBtn.addEventListener('click', function () {
    var on = !isPinned();
    if (on) root.setAttribute('data-toc', 'pinned'); else root.removeAttribute('data-toc');
    try { chrome.webview.postMessage('toc-pin:' + (on ? 1 : 0)); } catch (e) { }
    pinBtn.blur(); // иначе после «Открепить» карточка остаётся открытой из-за фокуса
    showPin();
    window.dispatchEvent(new Event('resize')); // колонка текста сдвинулась: таблицы, схемы, оглавление
    revealActive();
  });

  var bars = [], links = [], collapsed = [];
  heads.forEach(function (h, index) {
    var level = levels[index];
    var bar = document.createElement('span');
    bar.className = 'toc-bar l' + level;
    rail.appendChild(bar);
    bars.push(bar);

    var a = document.createElement('a');
    a.className = 'toc-link l' + level;
    a.href = '#' + h.id;
    var chev = document.createElement('span');
    chev.className = 'toc-chev';
    if (index + 1 < heads.length && levels[index + 1] > level) { // есть подразделы — ветку можно свернуть
      chev.title = 'Свернуть или развернуть раздел';
      chev.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation(); // не переходить к разделу
        collapsed[index] = !collapsed[index];
        applyCollapse();
      });
    }
    var label = document.createElement('span');
    label.className = 'toc-text';
    label.textContent = h.textContent.trim();
    a.appendChild(chev);
    a.appendChild(label);
    a.title = label.textContent;
    a.addEventListener('click', function (e) {
      e.preventDefault();
      picked = index; // в конце документа подсвечивать выбранный раздел, а не последний
      a.blur();       // иначе карточка остаётся открытой из-за фокуса
      h.scrollIntoView({ behavior: 'smooth', block: 'start' });
      schedule();
    });
    panel.appendChild(a);
    links.push(a);
    collapsed.push(false);
  });
  toc.appendChild(rail);
  toc.appendChild(panel);
  document.body.appendChild(toc);

  // Свёрнутая ветка прячет всё, что глубже неё, до следующего раздела того же или верхнего уровня.
  // Прятать — дело стилей и только в закреплённой панели; в карточке список всегда полный.
  function applyCollapse() {
    var hideDeeper = 99;
    for (var i = 0; i < links.length; i++) {
      if (levels[i] <= hideDeeper) hideDeeper = 99;
      var hidden = levels[i] > hideDeeper;
      links[i].classList.toggle('toc-hidden', hidden);
      var c = links[i].firstChild;
      c.classList.toggle('collapsed', !!collapsed[i]); // стрелка ▾ / ▸ рисуется стилями
      if (!hidden && collapsed[i]) hideDeeper = levels[i];
    }
  }
  // Текущий раздел внутри свёрнутой ветки — раскрыть все ветки над ним
  function expandTo(i) {
    var lv = levels[i], changed = false;
    for (var j = i - 1; j >= 0 && lv > 0; j--) {
      if (levels[j] >= lv) continue;
      if (collapsed[j]) { collapsed[j] = false; changed = true; }
      lv = levels[j];
    }
    if (changed) applyCollapse();
  }
  // Прокрутить сам список к текущему пункту (страницу не трогаем); шапка списка стоит сверху
  function revealActive() {
    var a = links[current];
    if (!a || !a.offsetHeight) return;
    var y = a.offsetTop - head.offsetHeight, h = a.offsetHeight, view = panel.clientHeight - head.offsetHeight;
    if (y < panel.scrollTop) panel.scrollTop = y - 6;
    else if (y + h > panel.scrollTop + view) panel.scrollTop = y + h - view + 6;
  }

  // Активный раздел — последний заголовок, ушедший выше верхней трети экрана
  var current = -1, picked = -1;
  function update() {
    var line = Math.min(140, window.innerHeight / 3), idx = 0;
    for (var i = 0; i < heads.length; i++) {
      if (heads[i].getBoundingClientRect().top <= line) idx = i; else break;
    }
    if (window.innerHeight + window.scrollY >= root.scrollHeight - 2) {
      // Долистали до конца: последние разделы могут так и не дойти до верха экрана
      var t = picked >= 0 ? heads[picked].getBoundingClientRect().top : -1;
      idx = t >= 0 && t < window.innerHeight ? picked : heads.length - 1;
    }
    if (idx === current) return;
    if (current >= 0) { bars[current].classList.remove('active'); links[current].classList.remove('active'); }
    bars[idx].classList.add('active');
    links[idx].classList.add('active');
    current = idx;
    expandTo(idx);
    if (isPinned()) revealActive();
  }

  var pending = false; // не чаще одного пересчёта на кадр — прокрутка не тормозит
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () { pending = false; update(); });
  }
  window.addEventListener('scroll', schedule, { passive: true });
  // Пользователь сам крутит страницу — выбор из оглавления больше не главный
  ['wheel', 'keydown', 'touchstart'].forEach(function (ev) {
    window.addEventListener(ev, function () { picked = -1; }, { passive: true });
  });
  window.addEventListener('resize', schedule);
  toc.addEventListener('mouseenter', function () { if (!isPinned()) revealActive(); });
  applyCollapse();
  update();
})();
