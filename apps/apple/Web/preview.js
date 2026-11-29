(() => {
  window.addEventListener('error', event => window.webkit.messageHandlers.readerError.postMessage(event.message || 'Ошибка ресурса'));
  window.addEventListener('unhandledrejection', event => window.webkit.messageHandlers.readerError.postMessage(String(event.reason)));
  const markdown = window.markdownit({ html: false, linkify: true });
  markdown.use(window.footnotes);
  const article = document.querySelector('.markdown-body');
  const renderImage = markdown.renderer.rules.image;
  const scripts = new Map();
  const themeButtons = document.querySelectorAll('.theme-toggle button');
  window.setThemeIndicator = mode => {
    document.documentElement.dataset.themeMode = mode;
    themeButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
  };
  themeButtons.forEach(button => button.addEventListener('click', () => {
    window.webkit.messageHandlers.theme.postMessage(button.dataset.mode);
  }));
  markdown.renderer.rules.image = (tokens, index, options, env, renderer) => {
    const image = tokens[index];
    const path = image.attrGet('src') || '';
    if (path && !/^(?:[a-z][a-z\d+.-]*:|[/\\#])/i.test(path)) {
      image.attrSet('src', `mdviewer://image/?path=${encodeURIComponent(path)}`);
    } else {
      image.attrs = image.attrs.filter(([name]) => name !== 'src');
    }
    return renderImage(tokens, index, options, env, renderer);
  };

  markdown.renderer.rules.link_open = (tokens, i, options, env, renderer) => {
    const href = tokens[i].attrGet('href') || '';
    if (href && !/^(?:#|[a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) {
      tokens[i].attrSet('href', 'mdviewer://local/?path=' + encodeURIComponent(href));
    }
    return renderer.renderToken(tokens, i, options);
  };
  window.addEventListener('wheel', event => {
    if (!(event.ctrlKey || event.metaKey) || event.target.closest('.mermaid-box')) return;
    event.preventDefault();
    window.webkit.messageHandlers.pageZoom.postMessage(event.deltaY < 0 ? 1 : -1);
  }, { passive: false });

  function loadScript(file, globalName) {
    if (!scripts.has(file)) {
      const pending = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = file;
        script.onload = () => window[globalName] ? resolve(window[globalName]) : reject(new Error(file));
        script.onerror = reject;
        document.head.append(script);
      });
      scripts.set(file, pending.catch(error => {
        scripts.delete(file);
        throw error;
      }));
    }
    return scripts.get(file);
  }

  let pageID;
  let readingHeadings = [];
  window.savedReadingPosition = () => {
    if (!pageID) return null;
    let start = 0, end = readingHeadings.length;
    while (start < end) {
      const mid = Math.floor((start + end) / 2);
      if (readingHeadings[mid].getBoundingClientRect().top <= 0) start = mid + 1;
      else end = mid;
    }
    const heading = readingHeadings[start - 1];
    return { page: pageID, y: window.scrollY, heading: heading?.id || '', offset: heading ? -heading.getBoundingClientRect().top : 0 };
  };
  function rememberPosition() {
    const place = window.savedReadingPosition();
    if (place) window.webkit.messageHandlers.position.postMessage(place);
  }
  window.addEventListener('scroll', rememberPosition, { passive: true });
  window.restorePosition = async (anchor, heading, offset, y, page) => {
    readingHeadings = [...article.querySelectorAll('h1[id],h2[id],h3[id]')];
    if (anchor || heading || y) {
      await Promise.allSettled([...article.querySelectorAll('img[src]')].map(image => image.decode()));
    }
    const target = document.getElementById(anchor || heading);
    if (target && anchor) target.scrollIntoView();
    else if (target) window.scrollTo(0, window.scrollY + target.getBoundingClientRect().top + offset);
    else window.scrollTo(0, y);
    pageID = page;
    if (anchor) rememberPosition();
  };
  window.renderMarkdown = async source => {
    const body = source.replace(/^---[ \t]*\r?\n(?:[\s\S]*?\n)?(?:---|\.\.\.)[ \t]*\r?(?:\n|$)/, '');
    article.innerHTML = markdown.render(body);
    const ids = new Set();
    for (const heading of article.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
      const base = heading.textContent.trim().toLowerCase().replace(/[^\p{L}\p{N}_\s-]/gu, '').replace(/\s+/g, '-') || 'section';
      let id = base;
      for (let i = 1; ids.has(id) || document.getElementById(id); i++) id = base + '-' + i;
      ids.add(id);
      heading.id = id;
    }
    for (const item of article.querySelectorAll('li')) {
      const container = item.firstElementChild?.matches('p') ? item.firstElementChild : item;
      const node = container.firstChild;
      if (node?.nodeType !== Node.TEXT_NODE || !/^\[[ xX]\]\s/.test(node.data)) continue;
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.disabled = true;
      box.checked = node.data[1] !== ' ';
      node.deleteData(0, 3);
      container.prepend(box);
      item.classList.add('task-list-item');
    }
    const scripts = [];
    if (article.querySelector('pre > code[class*="language-"]:not(.language-mermaid)')) scripts.push(loadScript('highlight.js', 'hljs'));
    if (article.querySelector('.language-mermaid')) scripts.push(loadScript('mermaid.js', 'mermaid'));
    await Promise.allSettled(scripts);
    await window.decorateDocument(source);
    article.setAttribute('aria-busy', 'false');
  };
})();
