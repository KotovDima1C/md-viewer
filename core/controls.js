// Общие элементы управления для WebView2 и WebKit.
window.initReaderControls = function (sendTheme) {
  const root = document.documentElement;
  const ru = /^ru\b/i.test(navigator.language);
  const modes = ['dark', 'light', 'system'];
  const titles = ru ? ['Тёмная тема', 'Светлая тема', 'Как в системе']
                    : ['Dark theme', 'Light theme', 'System theme'];
  // Общий центр (8, 8) и одинаковый масштаб независимо от метрик системного шрифта.
  const icon = shape => '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">' + shape + '</svg>';
  const icons = {
    dark: icon('<path fill="#ffc149" d="M14.65 9.1A6.75 6.75 0 1 1 6.9 1.35A5.8 5.8 0 0 0 14.65 9.1Z"/>'),
    light: icon('<circle cx="8" cy="8" r="4.1" fill="#ffc445"/>' +
      '<path d="M8 1v1 M8 14v1 M1 8h1 M14 8h1 M3 3l.8.8 M12.2 12.2l.8.8 M3 13l.8-.8 M12.2 3.8l.8-.8" stroke="#ffad20" stroke-width="1.6" stroke-linecap="round"/>'),
    system: icon('<g fill="none" stroke="currentColor">' +
      '<circle cx="8" cy="8" r="4" stroke-width="3"/>' +
      '<path d="M8 1v2 M8 13v2 M1 8h2 M13 8h2 M3 3l1.5 1.5 M11.5 11.5L13 13 M3 13l1.5-1.5 M11.5 4.5L13 3" stroke-width="2.6"/></g>'),
    copy: icon('<path d="M12.83 4.4a5.5 5.5 0 1 0 0 7.2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>')
  };
  const toggle = document.createElement('div');
  toggle.className = 'theme-toggle';
  toggle.lang = ru ? 'ru' : 'en';
  toggle.setAttribute('role', 'group');
  toggle.setAttribute('aria-label', ru ? 'Тема' : 'Theme');
  const buttons = modes.map((mode, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.mode = mode;
    button.innerHTML = icons[mode];
    button.title = titles[i];
    button.setAttribute('aria-label', titles[i]);
    toggle.append(button);
    return button;
  });

  const copyDoc = document.createElement('button');
  copyDoc.type = 'button';
  copyDoc.className = 'copy-doc';
  document.body.prepend(toggle, copyDoc);

  // Отсчёт от центра левой кнопки. Панель раскрывается вправо.
  const step = buttons[0].offsetWidth;
  const shift = i => i * step + 'px';
  buttons.forEach((button, i) => button.style.setProperty('--slot', shift(i)));
  window.setThemeIndicator = mode => {
    root.dataset.themeMode = mode;
    toggle.style.setProperty('--selected', shift(modes.indexOf(mode)));
    buttons.forEach(button => {
      const active = button.dataset.mode === mode;
      button.setAttribute('aria-pressed', String(active));
      button.tabIndex = active ? 0 : -1;
    });
  };
  window.setThemeIndicator(root.dataset.themeMode);

  let drag = null;
  let closeTimer;
  function open() {
    clearTimeout(closeTimer);
    toggle.classList.add('open');
  }
  function close() {
    clearTimeout(closeTimer);
    toggle.classList.remove('open');
  }
  function select(button) {
    const mode = button.dataset.mode;
    window.setThemeIndicator(mode);
    sendTheme(mode);
    // Сначала кружок доезжает до значка, затем панель сворачивается.
    clearTimeout(closeTimer);
    closeTimer = setTimeout(close, 200);
  }
  toggle.addEventListener('pointerenter', e => {
    if (e.pointerType === 'mouse' && !drag) open();
  });
  toggle.addEventListener('pointerleave', e => {
    if (e.pointerType === 'mouse' && !drag && !toggle.querySelector(':focus-visible')) close();
  });
  toggle.addEventListener('focusin', e => {
    if (e.target.matches(':focus-visible')) open();
  });
  toggle.addEventListener('focusout', e => {
    if (!drag && !toggle.contains(e.relatedTarget)) close();
  });
  toggle.addEventListener('keydown', e => {
    const direction = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!direction) return;
    e.preventDefault();
    open();
    buttons[(buttons.indexOf(e.target) + direction + buttons.length) % buttons.length].focus();
  });
  document.addEventListener('pointerdown', e => {
    if (!toggle.contains(e.target) && !drag) close();
  });

  toggle.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !e.isPrimary || drag) return;
    const wasOpen = toggle.classList.contains('open');
    open();
    drag = { id: e.pointerId, x: e.clientX, button: wasOpen && e.target.closest('button'),
             start: toggle.getBoundingClientRect().left + 1 + step / 2, moved: false };
    toggle.setPointerCapture(e.pointerId);
  });
  function position(x) {
    return Math.max(0, Math.min((buttons.length - 1) * step, x - drag.start));
  }
  toggle.addEventListener('pointermove', e => {
    if (e.pointerId !== drag?.id) return;
    if (!drag.moved && Math.abs(e.clientX - drag.x) < 3) return;
    drag.moved = true;
    toggle.classList.add('dragging');
    toggle.style.setProperty('--drag', position(e.clientX) + 'px');
  });
  function finish(e) {
    if (e.pointerId !== drag?.id) return;
    const button = drag.moved ? buttons[Math.round(position(e.clientX) / step)] : drag.button;
    drag = null;
    toggle.classList.remove('dragging');
    toggle.style.removeProperty('--drag');
    if (e.type !== 'pointerup') close();
    else if (button) select(button);
  }
  toggle.addEventListener('pointerup', finish);
  toggle.addEventListener('pointercancel', finish);
  toggle.addEventListener('lostpointercapture', finish);
  toggle.addEventListener('click', e => {
    // Мышь и касания уже обработаны в pointerup. Здесь — клавиатура и экранный диктор.
    if (e.detail === 0 && e.target.matches('button')) select(e.target);
  });

  const copy = ru ? 'Копировать' : 'Copy';
  const copied = ru ? 'Скопировано' : 'Copied';
  function setupCopy(button, title, send) {
    clearTimeout(button._timer);
    button.classList.remove('copied');
    button.lang = toggle.lang;
    button.setAttribute('aria-label', title);
    button.innerHTML = icons.copy + '<span aria-live="polite"></span>';
    const label = button.lastElementChild;
    label.textContent = copy;
    button.onclick = () => {
      send();
      label.textContent = copied;
      button.classList.add('copied');
      clearTimeout(button._timer);
      button._timer = setTimeout(() => {
        label.textContent = copy;
        button.classList.remove('copied');
      }, 1400);
    };
  }
  // WebKit может показать другой файл в том же окне. Заменяем обработчик документа.
  return function setupCopyButtons(sendDocument, sendCode) {
    setupCopy(copyDoc, ru ? 'Копировать весь документ в Markdown' : 'Copy document as Markdown', sendDocument);
    document.querySelectorAll('.markdown-body pre > code').forEach(code => {
      const pre = code.parentNode;
      const box = document.createElement('div');
      box.className = 'code-box';
      pre.replaceWith(box);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'copy-code';
      setupCopy(button, ru ? 'Копировать код' : 'Copy code', () => sendCode(code.textContent.replace(/\n$/, '')));
      box.append(pre, button);
    });
  };
};
