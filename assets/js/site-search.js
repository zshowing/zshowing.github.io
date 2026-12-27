(function() {
  'use strict';

  const MAX_RESULTS = 40;
  const SNIPPET_RADIUS = 44;

  const SCOPES = [
    { id: 'all', label: '全部' },
    { id: 'blog', label: '日志' },
    { id: 'thought', label: '想法' },
    { id: 'project', label: '项目' },
    { id: 'photo', label: '摄影' },
    { id: 'tag', label: '标签' },
    { id: 'acgbm', label: '书影游' }
  ];

  const TYPE_LABELS = {
    blog: '日志',
    thought: '想法',
    project: '项目',
    photo: '摄影',
    report: '报告',
    tag: '标签',
    book: '书',
    movie: '影',
    game: '游'
  };

  const SEARCH_SVG =
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">' +
    '<circle cx="10.8" cy="10.8" r="6.6" fill="none" stroke="currentColor" stroke-width="1.8"/>' +
    '<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M15.8 15.8L20.2 20.2"/>' +
    '</svg>';

  const CLOSE_SVG =
    '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">' +
    '<path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" d="M6 6l12 12M18 6L6 18"/>' +
    '</svg>';

  const CLEAR_SVG =
    '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">' +
    '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M7 7l10 10M17 7L7 17"/>' +
    '</svg>';

  const EXTERNAL_SVG =
    '<svg class="site-search-ext" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" focusable="false">' +
    '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M14 5h5v5M10 14L19 5M19 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>' +
    '</svg>';

  const SHUFFLE_SVG =
    '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" focusable="false">' +
    '<path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>' +
    '</svg>';

  const ENTITY_MAP = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&#x27;': "'",
    '&nbsp;': ' ',
    '&thinsp;': ' ',
    '&mdash;': '—',
    '&ndash;': '–',
    '&hellip;': '…',
    '&middot;': '·',
    '&ldquo;': '“',
    '&rdquo;': '”',
    '&lsquo;': '‘',
    '&rsquo;': '’'
  };

  function decodeEntities(str) {
    if (!str || str.indexOf('&') === -1) return str || '';
    return str.replace(
      /&(?:amp|lt|gt|quot|#39|#x27|nbsp|thinsp|mdash|ndash|hellip|middot|ldquo|rdquo|lsquo|rsquo);/g,
      (m) => ENTITY_MAP[m] || m
    );
  }

  function isApplePlatform() {
    const nav = navigator.userAgentData && navigator.userAgentData.platform
      ? navigator.userAgentData.platform
      : (navigator.platform || navigator.userAgent || '');
    return /Mac|iPhone|iPad|iPod/i.test(nav);
  }

  function isEditableTarget(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return Boolean(el.isContentEditable);
  }

  function hasOtherOpenModal(selfDialog) {
    const dialogs = document.querySelectorAll('dialog[open]');
    for (let i = 0; i < dialogs.length; i++) {
      if (dialogs[i] !== selfDialog) return true;
    }
    return false;
  }

  function appendHighlighted(container, text, tokens) {
    if (!text) return;
    if (!tokens || !tokens.length) {
      container.appendChild(document.createTextNode(text));
      return;
    }

    const lower = text.toLowerCase();
    const ranges = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (!tok) continue;
      let start = 0;
      let idx = lower.indexOf(tok, start);
      let hits = 0;
      while (idx !== -1 && hits < 12) {
        ranges.push([idx, idx + tok.length]);
        start = idx + tok.length;
        idx = lower.indexOf(tok, start);
        hits++;
      }
    }

    if (!ranges.length) {
      container.appendChild(document.createTextNode(text));
      return;
    }

    ranges.sort((a, b) => (a[0] - b[0]) || (b[1] - a[1]));
    const merged = [ranges[0]];
    for (let i = 1; i < ranges.length; i++) {
      const prev = merged[merged.length - 1];
      const curr = ranges[i];
      if (curr[0] <= prev[1]) {
        if (curr[1] > prev[1]) prev[1] = curr[1];
      } else {
        merged.push(curr);
      }
    }

    let cursor = 0;
    for (let i = 0; i < merged.length; i++) {
      const [s, e] = merged[i];
      if (s > cursor) {
        container.appendChild(document.createTextNode(text.slice(cursor, s)));
      }
      const mark = document.createElement('mark');
      mark.textContent = text.slice(s, e);
      container.appendChild(mark);
      cursor = e;
    }
    if (cursor < text.length) {
      container.appendChild(document.createTextNode(text.slice(cursor)));
    }
  }

  function extractSnippet(text, lowerText, tokens) {
    if (!text) return '';
    let firstPos = -1;
    let firstLen = 0;
    for (let i = 0; i < tokens.length; i++) {
      const pos = lowerText.indexOf(tokens[i]);
      if (pos !== -1 && (firstPos === -1 || pos < firstPos)) {
        firstPos = pos;
        firstLen = tokens[i].length;
      }
    }

    if (firstPos === -1) {
      return text.length > 100 ? text.slice(0, 100).trim() + '…' : text;
    }

    const start = Math.max(0, firstPos - SNIPPET_RADIUS);
    const end = Math.min(text.length, firstPos + firstLen + SNIPPET_RADIUS + 18);
    let snippet = text.slice(start, end).trim();
    if (start > 0) snippet = '…' + snippet;
    if (end < text.length) snippet = snippet + '…';
    return snippet;
  }

  let supportsDisplayTransition;
  function canTransitionDisplay() {
    if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
    if (!window.CSS || typeof window.CSS.supports !== 'function' || !window.CSS.supports('transition-behavior', 'allow-discrete') || !document.body) {
      return false;
    }
    const probe = document.createElement('div');
    probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
    document.body.appendChild(probe);
    getComputedStyle(probe).display;
    probe.style.display = 'none';
    supportsDisplayTransition = getComputedStyle(probe).display === 'block';
    probe.remove();
    return supportsDisplayTransition;
  }

  function supportsTopLayerExit() {
    return Boolean(window.CSS && typeof window.CSS.supports === 'function' && window.CSS.supports('overlay', 'auto') && canTransitionDisplay());
  }

  function initSiteSearch() {
    if (window.__siteSearchReady) return;
    const triggerBtn = document.getElementById('search-toggle');
    if (!triggerBtn) return;
    window.__siteSearchReady = true;

    const baseUrl = triggerBtn.dataset.baseurl || '';
    const isApple = isApplePlatform();
    const shortcutText = isApple ? '⌘K' : 'Ctrl+K';

    triggerBtn.setAttribute('aria-label', `全站搜索 (${shortcutText})`);
    triggerBtn.title = `全站搜索 (${shortcutText})`;

    let dialogEl = null;
    let inputEl = null;
    let clearBtn = null;
    let tabsEl = null;
    let statusTextEl = null;
    let wanderBtn = null;
    let resultsEl = null;
    let liveEl = null;

    let siteItems = null;
    let siteTags = null;
    let siteLoadPromise = null;
    let siteLoadError = false;

    let acgbmItems = null;
    let acgbmLoadPromise = null;
    let acgbmLoadError = false;

    let activeScope = 'all';
    let activeIndex = -1;
    let renderedItems = [];
    let lastFocusedEl = null;
    let isComposing = false;

    function preprocessSiteData(raw) {
      const items = Array.isArray(raw && raw.items) ? raw.items : [];
      const tags = Array.isArray(raw && raw.tags) ? raw.tags : [];

      siteItems = items.map((item, idx) => {
        const title = decodeEntities(item.title || '');
        const desc = decodeEntities(item.desc || '');
        const body = decodeEntities(item.body || '');
        const date = decodeEntities(item.date || '');
        const meta = decodeEntities(item.meta || '');
        const itemTags = Array.isArray(item.tags) ? item.tags : [];
        const cates = Array.isArray(item.cates) ? item.cates : [];
        const tagText = itemTags.concat(cates).join(' ');

        return {
          t: item.t,
          badge: TYPE_LABELS[item.t] || item.t,
          title,
          url: item.url || '/',
          date,
          meta,
          desc,
          body,
          tags: itemTags,
          cates,
          order: idx,
          _title: title.toLowerCase(),
          _desc: desc.toLowerCase(),
          _body: body.toLowerCase(),
          _tags: tagText.toLowerCase(),
          _meta: (meta + ' ' + date).toLowerCase()
        };
      });

      siteTags = tags
        .map((tag) => {
          const name = decodeEntities(tag.name || '');
          return {
            t: 'tag',
            badge: TYPE_LABELS.tag,
            title: name,
            url: tag.url || `${baseUrl}/tag/${encodeURIComponent(name)}/`,
            count: Number(tag.count) || 0,
            date: `${Number(tag.count) || 0} 篇日志`,
            desc: '',
            body: '',
            _title: name.toLowerCase(),
            _desc: '',
            _body: '',
            _tags: name.toLowerCase(),
            _meta: ''
          };
        })
        .sort((a, b) => (b.count - a.count) || a.title.localeCompare(b.title));
    }

    function loadSiteIndex() {
      if (siteItems !== null) return Promise.resolve();
      if (siteLoadPromise) return siteLoadPromise;

      siteLoadError = false;
      siteLoadPromise = fetch(`${baseUrl}/search.json`)
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json();
        })
        .then((data) => {
          preprocessSiteData(data);
        })
        .catch((err) => {
          console.error('Failed to load site search index:', err);
          siteLoadError = true;
          siteLoadPromise = null;
        });

      return siteLoadPromise;
    }

    function fetchAcgbmFile(type, filename) {
      if (window.ACGBMData && typeof window.ACGBMData.fetchTypeData === 'function') {
        return window.ACGBMData.fetchTypeData(type);
      }
      return fetch(`${baseUrl}/ACGBM/data/${filename}`).then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      });
    }

    function loadAcgbmIndex() {
      if (acgbmItems !== null) return Promise.resolve();
      if (acgbmLoadPromise) return acgbmLoadPromise;

      acgbmLoadError = false;
      acgbmLoadPromise = Promise.all([
        fetchAcgbmFile('book', 'books.json'),
        fetchAcgbmFile('movie', 'movies.json'),
        fetchAcgbmFile('game', 'games.json')
      ])
        .then(([books, movies, games]) => {
          const pack = (list, sub) =>
            (Array.isArray(list) ? list : []).map((entry) => {
              const title = decodeEntities(entry.t || '');
              const comment = decodeEntities(entry.c || '');
              const date = entry.d || '';
              const rating = Math.round(parseFloat(entry.r)) || 0;
              const stars = rating > 0 ? '★'.repeat(rating) : '';
              return {
                t: 'acgbm',
                sub,
                badge: TYPE_LABELS[sub] || '书影游',
                title,
                url: entry.l || `${baseUrl}/ACGBM/`,
                external: Boolean(entry.l),
                date,
                meta: stars,
                desc: comment,
                body: '',
                order: 0,
                _title: title.toLowerCase(),
                _desc: comment.toLowerCase(),
                _body: '',
                _tags: (TYPE_LABELS[sub] || '').toLowerCase(),
                _meta: `${date} ${entry.y || ''} ${rating ? rating + '星' : ''}`.toLowerCase()
              };
            });

          acgbmItems = []
            .concat(pack(books, 'book'))
            .concat(pack(movies, 'movie'))
            .concat(pack(games, 'game'))
            .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

          acgbmItems.forEach((item, idx) => {
            item.order = idx;
          });
        })
        .catch((err) => {
          console.error('Failed to load ACGBM search index:', err);
          acgbmLoadError = true;
          acgbmLoadPromise = null;
        });

      return acgbmLoadPromise;
    }

    function scoreItem(item, fullQuery, tokens) {
      let score = 0;
      let matchedDesc = false;
      let matchedBody = false;

      for (let i = 0; i < tokens.length; i++) {
        const tok = tokens[i];
        const inTitle = item._title.indexOf(tok);
        const inTags = item._tags.indexOf(tok);
        const inDesc = item._desc.indexOf(tok);
        const inMeta = item._meta.indexOf(tok);
        const inBody = item._body ? item._body.indexOf(tok) : -1;

        if (inTitle === -1 && inTags === -1 && inDesc === -1 && inMeta === -1 && inBody === -1) {
          return null;
        }

        if (inTitle !== -1) {
          score += 50;
          if (inTitle === 0) score += 16;
        }
        if (inTags !== -1) score += 32;
        if (inDesc !== -1) {
          score += 24;
          matchedDesc = true;
        }
        if (inMeta !== -1) score += 14;
        if (inBody !== -1) {
          score += 10 + Math.max(0, 4 - Math.floor(inBody / 400));
          matchedBody = true;
        }
      }

      if (item._title === fullQuery) {
        score += 160;
      } else if (item._title.startsWith(fullQuery)) {
        score += 95;
      } else if (item._title.indexOf(fullQuery) !== -1) {
        score += 55;
      } else if (item._desc.indexOf(fullQuery) !== -1) {
        score += 22;
      } else if (item._body && item._body.indexOf(fullQuery) !== -1) {
        score += 12;
      }

      if (item.t === 'tag') {
        score += Math.min(item.count, 20);
      } else if (activeScope === 'all' && item.t !== 'acgbm') {
        score += 6;
      }

      // 优先使用命中的摘要或正文上下文片段
      let snippet = '';
      if (matchedDesc && item.desc) {
        snippet = item.desc.length > 110
          ? extractSnippet(item.desc, item._desc, tokens)
          : item.desc;
      } else if (matchedBody && item.body) {
        snippet = extractSnippet(item.body, item._body, tokens);
      } else if (item.desc) {
        snippet = item.desc.length > 100 ? item.desc.slice(0, 100).trim() + '…' : item.desc;
      }

      return { item, score, snippet };
    }

    function getPoolForScope(scope) {
      if (scope === 'acgbm') return acgbmItems || [];
      if (scope === 'tag') return siteTags || [];
      const base = siteItems || [];
      if (scope === 'all') {
        let pool = base.concat(siteTags || []);
        if (acgbmItems) pool = pool.concat(acgbmItems);
        return pool;
      }
      return base.filter((item) => item.t === scope);
    }

    function pickRandomIndex(len) {
      if (len <= 1) return 0;
      if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
        const buf = new Uint32Array(1);
        window.crypto.getRandomValues(buf);
        return buf[0] % len;
      }
      return Math.floor(Math.random() * len);
    }

    function normalizePath(url) {
      try {
        const parsed = new URL(url, window.location.origin);
        return parsed.pathname.replace(/\/+$/, '') || '/';
      } catch (e) {
        return (url || '').replace(/\/+$/, '') || '/';
      }
    }

    function wanderRandom(scope, buttonEl) {
      const targetScope = scope || 'all';
      const loader = targetScope === 'acgbm' ? loadAcgbmIndex() : loadSiteIndex();
      const labelEl = buttonEl ? buttonEl.querySelector('[data-wander-label], span') : null;
      const origText = labelEl ? labelEl.textContent : '';
      if (buttonEl) {
        buttonEl.disabled = true;
        if (labelEl && buttonEl.dataset.loadingText) {
          labelEl.textContent = buttonEl.dataset.loadingText;
        }
      }

      return loader.then(() => {
        let pool;
        if (targetScope === 'all') {
          pool = (siteItems || []).slice();
        } else {
          pool = getPoolForScope(targetScope).slice();
        }

        const currentPath = normalizePath(window.location.pathname);
        const candidates = pool.filter((item) => item.external || normalizePath(item.url) !== currentPath);
        const finalPool = candidates.length ? candidates : pool;

        if (!finalPool.length) {
          if (buttonEl) {
            buttonEl.disabled = false;
            if (labelEl && origText) labelEl.textContent = origText;
          }
          if (statusTextEl) {
            statusTextEl.textContent = '暂时无法获取随机内容，请稍后再试';
          }
          return false;
        }

        const chosen = finalPool[pickRandomIndex(finalPool.length)];
        if (dialogEl && dialogEl.open) {
          dialogEl.close();
        }

        if (chosen.external) {
          if (buttonEl) {
            buttonEl.disabled = false;
            if (labelEl && origText) labelEl.textContent = origText;
          }
          window.open(chosen.url, '_blank', 'noopener,noreferrer');
        } else {
          window.location.href = chosen.url;
        }
        return true;
      });
    }

    function syncWanderButton() {
      if (!wanderBtn) return;
      const scopeObj = SCOPES.find((s) => s.id === activeScope);
      const isSpecific = activeScope !== 'all' && scopeObj;
      const label = isSpecific ? `随机一篇${scopeObj.label}` : '随便逛逛';
      wanderBtn.title = isSpecific ? `在「${scopeObj.label}」中随机漫游` : '随机漫游站内任意一篇日志、想法、项目或摄影集';
      const span = wanderBtn.querySelector('span');
      if (span) span.textContent = label;
    }

    function syncTabsUI() {
      if (!tabsEl) return;
      tabsEl.querySelectorAll('.site-search-tab').forEach((btn) => {
        const isActive = btn.dataset.scope === activeScope;
        btn.classList.toggle('is-active', isActive);
        btn.setAttribute('aria-selected', String(isActive));
      });
      syncWanderButton();
    }

    function setActiveIndex(nextIdx, shouldScroll) {
      const options = resultsEl ? resultsEl.querySelectorAll('.site-search-item') : [];
      if (!options.length) {
        activeIndex = -1;
        if (inputEl) inputEl.removeAttribute('aria-activedescendant');
        return;
      }

      if (nextIdx < 0) nextIdx = options.length - 1;
      if (nextIdx >= options.length) nextIdx = 0;

      if (activeIndex >= 0 && options[activeIndex]) {
        options[activeIndex].classList.remove('is-active');
        options[activeIndex].setAttribute('aria-selected', 'false');
      }

      activeIndex = nextIdx;
      const target = options[activeIndex];
      target.classList.add('is-active');
      target.setAttribute('aria-selected', 'true');
      if (inputEl) {
        inputEl.setAttribute('aria-activedescendant', target.id);
      }
      if (shouldScroll) {
        target.scrollIntoView({ block: 'nearest' });
      }
    }

    function buildResultItem(entry, idx, tokens) {
      const { item, snippet } = entry;
      const link = document.createElement('a');
      link.className = 'site-search-item';
      link.id = `site-search-opt-${idx}`;
      link.setAttribute('role', 'option');
      link.setAttribute('aria-selected', 'false');
      link.href = item.url;
      if (item.external) {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }

      const topRow = document.createElement('div');
      topRow.className = 'site-search-item-head';

      const badge = document.createElement('span');
      const badgeKind = item.sub || item.t;
      badge.className = `site-search-badge is-${badgeKind}`;
      badge.textContent = item.badge;
      topRow.appendChild(badge);

      const titleEl = document.createElement('span');
      titleEl.className = 'site-search-item-title';
      appendHighlighted(titleEl, item.title, tokens);
      topRow.appendChild(titleEl);

      if (item.external) {
        const extWrap = document.createElement('span');
        extWrap.className = 'site-search-ext-wrap';
        extWrap.innerHTML = EXTERNAL_SVG;
        topRow.appendChild(extWrap);
      }

      const metaRight = document.createElement('span');
      metaRight.className = 'site-search-item-meta';
      if (item.meta && item.t === 'acgbm') {
        const starsSpan = document.createElement('span');
        starsSpan.className = 'site-search-stars';
        starsSpan.textContent = item.meta;
        metaRight.appendChild(starsSpan);
      } else if (item.meta) {
        const metaSpan = document.createElement('span');
        metaSpan.textContent = item.meta;
        metaRight.appendChild(metaSpan);
      }
      if (item.date) {
        const dateSpan = document.createElement('span');
        dateSpan.className = 'site-search-item-date';
        dateSpan.textContent = item.date;
        metaRight.appendChild(dateSpan);
      }
      if (metaRight.childNodes.length) {
        topRow.appendChild(metaRight);
      }

      link.appendChild(topRow);

      if (snippet) {
        const snipEl = document.createElement('div');
        snipEl.className = 'site-search-item-snippet';
        appendHighlighted(snipEl, snippet, tokens);
        link.appendChild(snipEl);
      }

      if (item.t === 'blog' && item.tags && item.tags.length && tokens && tokens.length) {
        const matchedTags = item.tags.filter((tag) => {
          const lt = tag.toLowerCase();
          return tokens.some((tok) => lt.indexOf(tok) !== -1);
        });
        if (matchedTags.length) {
          const tagsRow = document.createElement('div');
          tagsRow.className = 'site-search-item-tags';
          matchedTags.slice(0, 4).forEach((tag) => {
            const chip = document.createElement('span');
            chip.className = 'site-search-mini-tag';
            chip.textContent = '# ';
            appendHighlighted(chip, tag, tokens);
            tagsRow.appendChild(chip);
          });
          link.appendChild(tagsRow);
        }
      }

      link.addEventListener('pointermove', () => {
        if (activeIndex !== idx) {
          setActiveIndex(idx, false);
        }
      });

      link.addEventListener('click', () => {
        if (!item.external && dialogEl && dialogEl.open) {
          dialogEl.close();
        }
      });

      return link;
    }

    function createAcgbmCta(rawQuery) {
      const wrap = document.createElement('div');
      wrap.className = 'site-search-acgbm-cta';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'site-search-acgbm-btn';
      btn.textContent = rawQuery
        ? `也在 2,200+ 条书影游记录中搜索「${rawQuery}」`
        : '按需加载 2,200+ 条书影游记录';
      btn.addEventListener('click', () => {
        btn.disabled = true;
        btn.textContent = '正在加载书影游索引…';
        loadAcgbmIndex().then(() => {
          render();
          if (inputEl) inputEl.focus();
        });
      });

      wrap.appendChild(btn);
      return wrap;
    }

    function renderLanding() {
      resultsEl.textContent = '';
      renderedItems = [];
      activeIndex = -1;

      if (activeScope === 'acgbm') {
        const preview = (acgbmItems || []).slice(0, 12);
        statusTextEl.textContent = `书影游索引已就绪 · 共 ${(acgbmItems || []).length} 条记录`;
        const head = document.createElement('div');
        head.className = 'site-search-section-label';
        head.textContent = '最近标记';
        resultsEl.appendChild(head);

        preview.forEach((item, idx) => {
          const entry = {
            item,
            snippet: item.desc ? (item.desc.length > 90 ? item.desc.slice(0, 90) + '…' : item.desc) : ''
          };
          renderedItems.push(entry);
          resultsEl.appendChild(buildResultItem(entry, idx, null));
        });
        setActiveIndex(0, false);
        return;
      }

      if (activeScope === 'all') {
        const blogs = (siteItems || []).filter((item) => item.t === 'blog').slice(0, 5);
        const totalDocs = (siteItems || []).length + (acgbmItems ? acgbmItems.length : 0);
        statusTextEl.textContent = acgbmItems
          ? `已索引 ${totalDocs} 篇内容与书影游记录、${(siteTags || []).length} 个标签`
          : `已索引 ${totalDocs} 篇站内内容、${(siteTags || []).length} 个标签`;

        if (blogs.length) {
          const head = document.createElement('div');
          head.className = 'site-search-section-label';
          head.textContent = '最近日志';
          resultsEl.appendChild(head);

          blogs.forEach((item, idx) => {
            const entry = {
              item,
              snippet: item.desc ? (item.desc.length > 90 ? item.desc.slice(0, 90) + '…' : item.desc) : ''
            };
            renderedItems.push(entry);
            resultsEl.appendChild(buildResultItem(entry, idx, null));
          });
        }

        if (siteTags && siteTags.length) {
          const tagHead = document.createElement('div');
          tagHead.className = 'site-search-section-label';
          tagHead.textContent = '热门标签';
          resultsEl.appendChild(tagHead);

          const tagWrap = document.createElement('div');
          tagWrap.className = 'site-search-tag-strip';
          siteTags.slice(0, 12).forEach((tag) => {
            const a = document.createElement('a');
            a.className = 'site-search-tag-pill';
            a.href = tag.url;
            a.textContent = tag.title;
            const countSpan = document.createElement('span');
            countSpan.textContent = String(tag.count);
            a.appendChild(countSpan);
            a.addEventListener('click', () => {
              if (dialogEl && dialogEl.open) dialogEl.close();
            });
            tagWrap.appendChild(a);
          });
          resultsEl.appendChild(tagWrap);
        }

        if (renderedItems.length) {
          setActiveIndex(0, false);
        }
        return;
      }

      const pool = getPoolForScope(activeScope);
      const preview = pool.slice(0, 12);
      const scopeObj = SCOPES.find((s) => s.id === activeScope);
      statusTextEl.textContent = `${scopeObj ? scopeObj.label : ''} · 共 ${pool.length} 项`;

      if (preview.length) {
        const head = document.createElement('div');
        head.className = 'site-search-section-label';
        head.textContent = activeScope === 'tag' ? '按文章数排序' : '最近更新';
        resultsEl.appendChild(head);

        preview.forEach((item, idx) => {
          const entry = {
            item,
            snippet: item.desc ? (item.desc.length > 90 ? item.desc.slice(0, 90) + '…' : item.desc) : ''
          };
          renderedItems.push(entry);
          resultsEl.appendChild(buildResultItem(entry, idx, null));
        });
        setActiveIndex(0, false);
      }
    }

    function render() {
      if (!resultsEl || !inputEl) return;

      const rawQuery = inputEl.value.trim();
      if (clearBtn) {
        clearBtn.hidden = rawQuery.length === 0;
      }

      if (activeScope === 'acgbm') {
        if (acgbmLoadError) {
          statusTextEl.textContent = '书影游索引加载失败';
          resultsEl.textContent = '';
          const errBox = document.createElement('div');
          errBox.className = 'site-search-empty';
          errBox.textContent = '书影游数据加载失败，请检查网络后重试。';
          resultsEl.appendChild(errBox);
          return;
        }
        if (acgbmItems === null) {
          statusTextEl.textContent = '正在加载书影游索引…';
          resultsEl.textContent = '';
          const loading = document.createElement('div');
          loading.className = 'site-search-empty';
          loading.textContent = '正在加载 2,200+ 条书影游记录…';
          resultsEl.appendChild(loading);
          loadAcgbmIndex().then(render);
          return;
        }
      } else {
        if (siteLoadError) {
          statusTextEl.textContent = '搜索索引加载失败';
          resultsEl.textContent = '';
          const errBox = document.createElement('div');
          errBox.className = 'site-search-empty';
          errBox.textContent = '索引加载失败，请刷新页面后再试。';
          resultsEl.appendChild(errBox);
          return;
        }
        if (siteItems === null) {
          statusTextEl.textContent = '正在加载全站索引…';
          resultsEl.textContent = '';
          const loading = document.createElement('div');
          loading.className = 'site-search-empty';
          loading.textContent = '正在加载全站索引…';
          resultsEl.appendChild(loading);
          return;
        }
      }

      if (!rawQuery) {
        renderLanding();
        return;
      }

      const fullQuery = rawQuery.toLowerCase();
      const tokens = fullQuery.split(/\s+/).filter(Boolean);
      const pool = getPoolForScope(activeScope);
      const matches = [];

      for (let i = 0; i < pool.length; i++) {
        const res = scoreItem(pool[i], fullQuery, tokens);
        if (res) matches.push(res);
      }

      matches.sort((a, b) => (b.score - a.score) || (a.item.order - b.item.order));

      const total = matches.length;
      const sliced = matches.slice(0, MAX_RESULTS);
      renderedItems = sliced;
      activeIndex = -1;
      resultsEl.textContent = '';

      if (total === 0) {
        statusTextEl.textContent = '未找到匹配内容';
        if (liveEl) liveEl.textContent = '未找到匹配内容';

        const empty = document.createElement('div');
        empty.className = 'site-search-empty';
        empty.textContent = `没有找到与「${rawQuery}」相关的内容`;
        resultsEl.appendChild(empty);

        if (activeScope === 'all' && acgbmItems === null) {
          resultsEl.appendChild(createAcgbmCta(rawQuery));
        }
        return;
      }

      const statusMsg = total > MAX_RESULTS
        ? `找到 ${total} 条结果（显示前 ${MAX_RESULTS} 条）`
        : `找到 ${total} 条结果`;
      statusTextEl.textContent = statusMsg;
      if (liveEl) liveEl.textContent = statusMsg;

      const frag = document.createDocumentFragment();
      sliced.forEach((entry, idx) => {
        frag.appendChild(buildResultItem(entry, idx, tokens));
      });
      resultsEl.appendChild(frag);

      if (activeScope === 'all' && acgbmItems === null) {
        resultsEl.appendChild(createAcgbmCta(rawQuery));
      }

      resultsEl.scrollTop = 0;
      setActiveIndex(0, false);
    }

    function ensureDialog() {
      if (dialogEl) return dialogEl;

      dialogEl = document.createElement('dialog');
      dialogEl.className = 'site-search-dialog';
      dialogEl.setAttribute('aria-label', '全站搜索');
      dialogEl.setAttribute('closedby', 'any');

      const panel = document.createElement('div');
      panel.className = 'site-search-panel';

      // 顶部输入栏
      const header = document.createElement('div');
      header.className = 'site-search-header';

      const iconWrap = document.createElement('span');
      iconWrap.className = 'site-search-input-icon';
      iconWrap.innerHTML = SEARCH_SVG;

      inputEl = document.createElement('input');
      inputEl.type = 'search';
      inputEl.className = 'site-search-input';
      inputEl.placeholder = '搜索日志、日常想法、项目、摄影、标签…';
      inputEl.setAttribute('autocomplete', 'off');
      inputEl.setAttribute('autocorrect', 'off');
      inputEl.setAttribute('spellcheck', 'false');
      inputEl.setAttribute('role', 'combobox');
      inputEl.setAttribute('aria-autocomplete', 'list');
      inputEl.setAttribute('aria-expanded', 'true');
      inputEl.setAttribute('aria-controls', 'site-search-results');
      inputEl.setAttribute('aria-label', '搜索站内内容');

      clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'site-search-clear';
      clearBtn.setAttribute('aria-label', '清空关键词');
      clearBtn.hidden = true;
      clearBtn.innerHTML = CLEAR_SVG;
      clearBtn.addEventListener('click', () => {
        inputEl.value = '';
        inputEl.focus();
        render();
      });

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'site-search-close';
      closeBtn.setAttribute('aria-label', '关闭搜索');
      closeBtn.title = '关闭 (Esc)';
      closeBtn.innerHTML = CLOSE_SVG;
      closeBtn.addEventListener('click', () => closeSearch());

      header.appendChild(iconWrap);
      header.appendChild(inputEl);
      header.appendChild(clearBtn);
      header.appendChild(closeBtn);

      // 范围筛选栏
      tabsEl = document.createElement('div');
      tabsEl.className = 'site-search-tabs';
      tabsEl.setAttribute('role', 'tablist');
      tabsEl.setAttribute('aria-label', '搜索范围');

      SCOPES.forEach((scope) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'site-search-tab';
        btn.dataset.scope = scope.id;
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', String(scope.id === activeScope));
        btn.textContent = scope.label;
        if (scope.id === activeScope) btn.classList.add('is-active');
        btn.addEventListener('click', () => {
          if (activeScope === scope.id) return;
          activeScope = scope.id;
          syncTabsUI();
          render();
          inputEl.focus();
        });
        tabsEl.appendChild(btn);
      });

      // 状态条（左侧计数 + 右侧「随便逛逛」随机漫游）
      const statusBar = document.createElement('div');
      statusBar.className = 'site-search-status';

      statusTextEl = document.createElement('span');
      statusTextEl.className = 'site-search-status-text';

      wanderBtn = document.createElement('button');
      wanderBtn.type = 'button';
      wanderBtn.className = 'site-search-wander';
      wanderBtn.innerHTML = SHUFFLE_SVG + '<span>随便逛逛</span>';
      wanderBtn.addEventListener('click', () => {
        wanderRandom(activeScope, wanderBtn);
      });

      statusBar.appendChild(statusTextEl);
      statusBar.appendChild(wanderBtn);
      syncWanderButton();

      // 结果列表
      resultsEl = document.createElement('div');
      resultsEl.id = 'site-search-results';
      resultsEl.className = 'site-search-results';
      resultsEl.setAttribute('role', 'listbox');
      resultsEl.setAttribute('aria-label', '搜索结果');

      liveEl = document.createElement('div');
      liveEl.className = 'site-search-sr-only';
      liveEl.setAttribute('aria-live', 'polite');
      liveEl.setAttribute('aria-atomic', 'true');

      // 底部快捷键提示
      const footer = document.createElement('div');
      footer.className = 'site-search-footer';
      footer.innerHTML =
        '<span class="site-search-hints">' +
          '<span class="site-search-hint"><kbd>↑</kbd><kbd>↓</kbd> 选择</span>' +
          '<span class="site-search-hint"><kbd>↵</kbd> 打开</span>' +
          '<span class="site-search-hint"><kbd>Esc</kbd> 关闭</span>' +
        '</span>' +
        `<span class="site-search-shortcut-note"><kbd>${shortcutText}</kbd> 或 <kbd>/</kbd> 随时唤起</span>`;

      panel.appendChild(header);
      panel.appendChild(tabsEl);
      panel.appendChild(statusBar);
      panel.appendChild(resultsEl);
      panel.appendChild(footer);
      panel.appendChild(liveEl);
      dialogEl.appendChild(panel);

      // 点击遮罩层关闭（兼容未实现 closedby="any" 的浏览器）
      dialogEl.addEventListener('click', (e) => {
        if (e.target === dialogEl) {
          closeSearch();
        }
      });

      // 拦截 Esc / 原生 light-dismiss 的 cancel 事件，为不支持 overlay 过渡的浏览器（Safari/Firefox）补齐退场过渡
      dialogEl.addEventListener('cancel', (e) => {
        if (!supportsTopLayerExit()) {
          e.preventDefault();
          closeSearch();
        }
      });

      dialogEl.addEventListener('close', () => {
        dialogEl.removeAttribute('data-closing');
        if (lastFocusedEl && typeof lastFocusedEl.focus === 'function' && lastFocusedEl.isConnected) {
          lastFocusedEl.focus();
        }
        lastFocusedEl = null;
      });

      // 中文输入法防误触
      inputEl.addEventListener('compositionstart', () => {
        isComposing = true;
      });
      inputEl.addEventListener('compositionend', () => {
        isComposing = false;
        render();
      });
      inputEl.addEventListener('input', () => {
        render();
      });

      inputEl.addEventListener('keydown', (e) => {
        if (isComposing || e.isComposing || e.keyCode === 229) return;

        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setActiveIndex(activeIndex + 1, true);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setActiveIndex(activeIndex - 1, true);
        } else if (e.key === 'Enter' && activeIndex >= 0 && renderedItems[activeIndex]) {
          e.preventDefault();
          const targetItem = renderedItems[activeIndex].item;
          if (targetItem.external || e.metaKey || e.ctrlKey) {
            window.open(targetItem.url, '_blank', 'noopener,noreferrer');
          } else {
            dialogEl.close();
            window.location.href = targetItem.url;
          }
        }
      });

      document.body.appendChild(dialogEl);
      return dialogEl;
    }

    function closeSearch(immediate) {
      if (!dialogEl || !dialogEl.open) return;
      if (immediate || supportsTopLayerExit()) {
        dialogEl.removeAttribute('data-closing');
        dialogEl.close();
        return;
      }
      if (dialogEl.hasAttribute('data-closing')) return;
      dialogEl.setAttribute('data-closing', '');
      const animations = typeof dialogEl.getAnimations === 'function'
        ? dialogEl.getAnimations({ subtree: false })
        : [];
      if (!animations.length) {
        dialogEl.removeAttribute('data-closing');
        dialogEl.close();
        return;
      }
      Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((resolve) => setTimeout(resolve, 400))
      ]).then(() => {
        if (!dialogEl || !dialogEl.hasAttribute('data-closing')) return;
        dialogEl.removeAttribute('data-closing');
        if (dialogEl.open) dialogEl.close();
      });
    }

    function openSearch() {
      const dlg = ensureDialog();
      if (dlg.open) {
        if (dlg.hasAttribute('data-closing')) {
          dlg.removeAttribute('data-closing');
          inputEl.focus();
          return;
        }
        closeSearch();
        return;
      }

      lastFocusedEl = document.activeElement;
      if (typeof dlg.showModal === 'function') {
        dlg.showModal();
      } else {
        dlg.setAttribute('open', '');
      }

      // 若当前在 /ACGBM/ 页面且数据已在内存，可直接复用
      inputEl.focus();
      inputEl.select();
      render();

      if (siteItems === null) {
        loadSiteIndex().then(() => {
          if (dlg.open) render();
        });
      }
    }

    triggerBtn.addEventListener('click', openSearch);

    // 绑定页面内声明式入口（如 404 页的搜索/随机漫游按钮）
    document.querySelectorAll('[data-search-shortcut]').forEach((el) => {
      el.textContent = shortcutText;
    });

    document.querySelectorAll('[data-open-search]').forEach((btn) => {
      btn.addEventListener('click', () => openSearch());
    });

    document.querySelectorAll('[data-wander-random]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const scope = btn.dataset.wanderRandom || 'all';
        wanderRandom(scope, btn);
      });
    });

    window.SiteSearch = {
      open: openSearch,
      wander: wanderRandom
    };

    document.addEventListener('keydown', (e) => {
      // ⌘K / Ctrl+K 随时切换搜索
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        if (hasOtherOpenModal(dialogEl)) return;
        e.preventDefault();
        openSearch();
        return;
      }

      // 焦点不在输入框时按 / 快速打开搜索
      if (
        e.key === '/' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !isEditableTarget(e.target) &&
        !(dialogEl && dialogEl.open) &&
        !hasOtherOpenModal(dialogEl)
      ) {
        e.preventDefault();
        openSearch();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSiteSearch);
  } else {
    initSiteSearch();
  }
})();
