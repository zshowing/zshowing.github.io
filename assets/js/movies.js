(function() {
  'use strict';

  const BATCH_SIZE = 60;
  const MAX_MORPH = 12;
  const MAX_RISE = 12;
  const dataCache = {};
  let activeRequestId = 0;
  let activeObserver = null;
  let initialLoadObserver = null;
  let hasTriggeredLoad = false;
  let activeListTransition = null;
  let activeCardAnims = [];

  const TYPE_MAP = {
    book: { short: '书', label: '书籍', action: '阅读', folder: 'books', json: 'books.json' },
    movie: { short: '影', label: '影视剧', action: '看', folder: 'movies', json: 'movies.json' },
    game: { short: '游', label: '游戏', action: '玩', folder: 'games', json: 'games.json' }
  };

  function syncSectionButtons(section) {
    if (!section) return;
    const items = Array.from(section.querySelectorAll('.top-pick-item'));
    if (!items.length) return;
    const allOpen = items.every((d) => d.open);
    const anyOpen = items.some((d) => d.open);

    section.querySelectorAll('.expand-all-button').forEach((btn) => {
      const isBottom = btn.classList.contains('at-bottom');
      if (isBottom) {
        btn.classList.toggle('movie-on', anyOpen);
      }
      btn.setAttribute('aria-expanded', String(allOpen));
      btn.textContent = allOpen ? '收起全部详情' : '展开全部详情';
    });
  }

  function createCoverFallback(title, isLarge) {
    const box = document.createElement('div');
    box.className = isLarge ? 'movie-cover-fallback is-large' : 'movie-cover-fallback';
    box.textContent = title || '暂无封面';
    return box;
  }

  function bindTopPickFallbacks() {
    document.querySelectorAll('.top-pick-cover img').forEach((img) => {
      const replaceBroken = () => {
        if (!img.parentNode) return;
        const fallback = createCoverFallback(img.alt, false);
        img.parentNode.replaceChild(fallback, img);
      };
      if (img.complete && img.naturalWidth === 0) {
        replaceBroken();
      } else {
        img.addEventListener('error', replaceBroken, { once: true });
      }
    });
  }

  function expandMovie() {
    document.querySelectorAll('.top-pick-group').forEach((group) => {
      group.addEventListener('toggle', (e) => {
        if (e.target && e.target.classList && e.target.classList.contains('top-pick-item')) {
          syncSectionButtons(group);
        }
      }, true);
    });
  }

  function expandAllMovies() {
    document.querySelectorAll('.expand-all-button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const group = btn.closest('.top-pick-group');
        if (!group) return;
        const items = Array.from(group.querySelectorAll('.top-pick-item'));
        const allOpen = items.length > 0 && items.every((d) => d.open);
        const nextOpen = !allOpen;

        items.forEach((d) => {
          d.open = nextOpen;
        });
        syncSectionButtons(group);
      });
    });
  }

  function updateMoviesListTitle(type, year, rate) {
    const typeConfig = TYPE_MAP[type] || { label: '书影游', action: '标记' };
    const typeString = typeConfig.label;
    const actionString = typeConfig.action;

    let title = year ? `${year}年${actionString}过的` : `全部${actionString}过的`;

    if (rate && !rate.includes('全部')) {
      title += rate;
    }

    title += typeString;
    const heading = document.querySelector('.movies-list h2');
    if (heading) {
      heading.textContent = title;
    }
  }

  function getBaseUrl() {
    const wrap = document.querySelector('.movies-list');
    return (wrap && wrap.dataset.baseurl) ? wrap.dataset.baseurl : '';
  }

  async function fetchTypeData(type) {
    if (dataCache[type]) return dataCache[type];
    const config = TYPE_MAP[type];
    if (!config) return [];

    const url = `${getBaseUrl()}/ACGBM/data/${config.json}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const items = await res.json();
    dataCache[type] = items;
    return items;
  }

  function getItemKey(item, type) {
    return `${type}:${item.f || item.l || item.t || ''}`;
  }

  function cancelActiveListAnimations() {
    if (activeListTransition) {
      try { activeListTransition.skipTransition(); } catch (e) {}
      activeListTransition = null;
    }
    if (activeCardAnims.length) {
      activeCardAnims.forEach((anim) => {
        try { anim.cancel(); } catch (e) {}
      });
      activeCardAnims = [];
    }
  }

  function animateCardsCascade(container) {
    if (!container || prefersReducedMotion() || typeof Element.prototype.animate !== 'function') return;
    const vh = window.innerHeight || document.documentElement.clientHeight || 860;
    const cards = Array.from(container.querySelectorAll('.movie-single'));
    let animated = 0;

    for (let i = 0; i < cards.length && animated < MAX_RISE; i += 1) {
      const card = cards[i];
      const rect = card.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      if (rect.bottom < -40 || rect.top > vh + 140) continue;

      const anim = card.animate(
        [
          { opacity: 0, transform: 'translate3d(0, 18px, 0) scale(0.985)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' }
        ],
        {
          duration: 380,
          delay: animated * 26,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'backwards'
        }
      );
      activeCardAnims.push(anim);
      animated += 1;
    }
  }

  function buildCard(item, type, baseUrl, isMixed) {
    const config = TYPE_MAP[type];
    const card = document.createElement('article');
    card.className = 'movie-single';
    card.dataset.itemKey = getItemKey(item, type);

    const coverLink = document.createElement('a');
    coverLink.className = 'movie-cover-link';
    if (item.l) {
      coverLink.href = item.l;
      coverLink.target = '_blank';
      coverLink.rel = 'noopener noreferrer';
    } else {
      coverLink.href = '#';
      coverLink.addEventListener('click', (e) => e.preventDefault());
    }

    const img = document.createElement('img');
    img.src = `${baseUrl}/assets/acg-covers/${config.folder}/${encodeURIComponent(item.f)}`;
    img.alt = item.t || '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.width = 200;
    img.height = 270;
    img.addEventListener('error', () => {
      if (img.parentNode) {
        img.parentNode.replaceChild(createCoverFallback(item.t, false), img);
      }
    }, { once: true });

    coverLink.appendChild(img);
    card.appendChild(coverLink);

    const body = document.createElement('div');
    body.className = 'movie-card-body';

    const head = document.createElement('div');
    head.className = 'movie-card-head';

    const titleLink = document.createElement('a');
    titleLink.className = 'movie-title-link';
    titleLink.textContent = item.t || '';
    if (item.l) {
      titleLink.href = item.l;
      titleLink.target = '_blank';
      titleLink.rel = 'noopener noreferrer';
    } else {
      titleLink.href = '#';
      titleLink.addEventListener('click', (e) => e.preventDefault());
    }
    head.appendChild(titleLink);

    const ratingVal = Math.max(0, Math.min(5, Math.round(parseFloat(item.r)) || 0));
    if (ratingVal > 0) {
      const ratingEl = document.createElement('div');
      ratingEl.className = 'movie-rating';
      ratingEl.setAttribute('aria-label', `${ratingVal} 星`);
      const svgNS = 'http://www.w3.org/2000/svg';
      for (let i = 1; i <= 5; i++) {
        const star = document.createElementNS(svgNS, 'svg');
        star.setAttribute('class', i <= ratingVal ? 'movie-star-icon is-on' : 'movie-star-icon');
        star.setAttribute('viewBox', '0 0 24 24');
        star.setAttribute('width', '12');
        star.setAttribute('height', '12');
        star.setAttribute('aria-hidden', 'true');
        star.setAttribute('focusable', 'false');
        const path = document.createElementNS(svgNS, 'path');
        path.setAttribute('fill', 'currentColor');
        path.setAttribute('d', 'M12 2l2.92 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l7.08-1.01L12 2z');
        star.appendChild(path);
        ratingEl.appendChild(star);
      }
      head.appendChild(ratingEl);
    }

    body.appendChild(head);

    if (item.c) {
      const commentEl = document.createElement('p');
      commentEl.className = 'movie-comment';
      commentEl.textContent = item.c;
      body.appendChild(commentEl);
    }

    if (item.d) {
      const dateEl = document.createElement('div');
      dateEl.className = 'movie-date';
      dateEl.textContent = isMixed ? `${config.short} · ${item.d} 标记` : `${item.d} 标记`;
      body.appendChild(dateEl);
    }

    card.appendChild(body);
    return card;
  }

  function sortItems(items) {
    return items.slice().sort((a, b) => (b.d || '').localeCompare(a.d || ''));
  }

  function commitRenderedItems(container, statusEl, items, type) {
    if (activeObserver) {
      activeObserver.disconnect();
      activeObserver = null;
    }

    container.textContent = '';

    if (items.length === 0) {
      if (statusEl) statusEl.textContent = '暂无符合条件的记录';
      return;
    }

    const sorted = sortItems(items);
    if (statusEl) statusEl.textContent = `共 ${sorted.length} 条记录`;

    const baseUrl = getBaseUrl();
    const isMixed = !type;
    let rendered = 0;

    function appendNextBatch() {
      const fragment = document.createDocumentFragment();
      const end = Math.min(rendered + BATCH_SIZE, sorted.length);
      for (let i = rendered; i < end; i++) {
        const item = sorted[i];
        fragment.appendChild(buildCard(item, item._type || type, baseUrl, isMixed));
      }
      rendered = end;

      const existingSentinel = container.querySelector('.movie-load-sentinel');
      if (existingSentinel) {
        container.insertBefore(fragment, existingSentinel);
      } else {
        container.appendChild(fragment);
      }

      if (rendered >= sorted.length) {
        if (existingSentinel) existingSentinel.remove();
        if (activeObserver) {
          activeObserver.disconnect();
          activeObserver = null;
        }
      }
    }

    appendNextBatch();

    if (rendered < sorted.length) {
      const sentinel = document.createElement('div');
      sentinel.className = 'movie-load-sentinel';
      const loadMoreBtn = document.createElement('button');
      loadMoreBtn.type = 'button';
      loadMoreBtn.className = 'movie-load-more';
      loadMoreBtn.textContent = '加载更多';
      loadMoreBtn.addEventListener('click', appendNextBatch);
      sentinel.appendChild(loadMoreBtn);
      container.appendChild(sentinel);

      if (typeof IntersectionObserver === 'function') {
        activeObserver = new IntersectionObserver((entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            appendNextBatch();
          }
        }, { rootMargin: '400px 0px' });
        activeObserver.observe(sentinel);
      }
    }
  }

  function renderItems(container, statusEl, items, type, animate) {
    cancelActiveListAnimations();

    if (!animate || prefersReducedMotion()) {
      commitRenderedItems(container, statusEl, items, type);
      return;
    }

    const oldCards = Array.from(container.querySelectorAll('.movie-single[data-item-key]'));
    const canViewTransition = typeof document.startViewTransition === 'function' && oldCards.length > 0 && items.length > 0;

    if (canViewTransition) {
      const vh = window.innerHeight || document.documentElement.clientHeight || 860;
      const sortedPreview = sortItems(items).slice(0, BATCH_SIZE);
      const nextKeySet = new Set(sortedPreview.map((item) => getItemKey(item, item._type || type)));

      const sharedOld = [];
      for (let i = 0; i < oldCards.length && sharedOld.length < MAX_MORPH; i += 1) {
        const card = oldCards[i];
        const key = card.dataset.itemKey;
        if (!key || !nextKeySet.has(key)) continue;
        const cover = card.querySelector('.movie-cover-link');
        if (!cover) continue;
        const rect = cover.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        if (rect.bottom > -160 && rect.top < vh + 240) {
          sharedOld.push({ key, cover });
        }
      }

      if (sharedOld.length > 0) {
        const tagged = [];
        const keyToSlot = new Map();
        sharedOld.forEach((entry, slot) => {
          entry.cover.style.viewTransitionName = `vt-sheet-${slot}`;
          tagged.push(entry.cover);
          keyToSlot.set(entry.key, slot);
        });

        const toolbarEl = document.querySelector('.movie-toolbar');
        if (toolbarEl) {
          const tr = toolbarEl.getBoundingClientRect();
          if (tr.bottom > 0 && tr.top < vh) {
            toolbarEl.style.viewTransitionName = 'vt-photo-toolbar';
            tagged.push(toolbarEl);
          }
        }

        const rootEl = document.documentElement;
        rootEl.classList.add('vt-sheet-switch');

        let cleaned = false;
        const cleanup = () => {
          if (cleaned) return;
          cleaned = true;
          clearTimeout(failsafe);
          tagged.forEach((el) => { el.style.viewTransitionName = ''; });
          rootEl.classList.remove('vt-sheet-switch');
          if (activeListTransition === vt) {
            activeListTransition = null;
          }
        };

        const vt = document.startViewTransition(() => {
          commitRenderedItems(container, statusEl, items, type);
          const newCards = Array.from(container.querySelectorAll('.movie-single[data-item-key]'));
          const matchedNew = new Set();
          newCards.forEach((card) => {
            const slot = keyToSlot.get(card.dataset.itemKey);
            if (slot === undefined) return;
            const cover = card.querySelector('.movie-cover-link');
            if (!cover) return;
            const img = cover.querySelector('img');
            if (img && img.loading === 'lazy') img.loading = 'eager';
            cover.style.viewTransitionName = `vt-sheet-${slot}`;
            tagged.push(cover);
            matchedNew.add(card);
          });

          let riseSlot = 0;
          for (let i = 0; i < newCards.length && riseSlot < MAX_RISE; i += 1) {
            const card = newCards[i];
            if (matchedNew.has(card)) continue;
            const r = card.getBoundingClientRect();
            if (r.width <= 0 || r.height <= 0) continue;
            if (r.bottom > -40 && r.top < vh + 120) {
              card.style.viewTransitionName = `vt-sheet-rise-${riseSlot}`;
              tagged.push(card);
              riseSlot += 1;
            }
          }
        });

        activeListTransition = vt;
        const failsafe = setTimeout(cleanup, 1500);
        if (vt && vt.finished) {
          vt.finished.then(cleanup, cleanup);
        } else {
          cleanup();
        }
        return;
      }
    }

    commitRenderedItems(container, statusEl, items, type);
    animateCardsCascade(container);
  }

  function cancelInitialLoadObserver() {
    hasTriggeredLoad = true;
    if (initialLoadObserver) {
      initialLoadObserver.disconnect();
      initialLoadObserver = null;
    }
  }

  function setGroupSelection(group, targetBtn) {
    if (!group || !targetBtn) return;
    group.querySelectorAll('button').forEach((btn) => {
      const active = btn === targetBtn;
      btn.classList.toggle('selected', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function ensureFilterDefaults() {
    ['.movie-type', '.movie-year', '.movie-rate'].forEach((selector) => {
      const group = document.querySelector(selector);
      if (!group || group.querySelector('button.selected')) return;
      const allBtn = group.querySelector('button[data-value=""]');
      if (allBtn) setGroupSelection(group, allBtn);
    });
  }

  async function filterMovies(options) {
    const opts = options || {};
    const animate = opts.animate !== false;
    cancelInitialLoadObserver();
    ensureFilterDefaults();
    const typeEl = document.querySelector('.movie-type .selected');
    const yearEl = document.querySelector('.movie-year .selected');
    const rateEl = document.querySelector('.movie-rate .selected');
    const container = document.getElementById('all-movies');
    const statusEl = document.getElementById('movie-status');
    if (!container) return false;

    const type = typeEl ? typeEl.dataset.value : '';
    const year = yearEl ? yearEl.dataset.value : '';
    const rate = rateEl ? rateEl.dataset.value : '';
    const rateText = rateEl ? rateEl.textContent : '';

    updateMoviesListTitle(type, year, rateText);

    const requestId = ++activeRequestId;
    if (statusEl) statusEl.textContent = '加载中…';

    try {
      let allItems;
      if (type) {
        allItems = await fetchTypeData(type);
      } else {
        const [books, movies, games] = await Promise.all([
          fetchTypeData('book'),
          fetchTypeData('movie'),
          fetchTypeData('game')
        ]);
        allItems = []
          .concat(books.map((item) => Object.assign({ _type: 'book' }, item)))
          .concat(movies.map((item) => Object.assign({ _type: 'movie' }, item)))
          .concat(games.map((item) => Object.assign({ _type: 'game' }, item)));
      }
      if (requestId !== activeRequestId) return false;

      const targetRate = rate ? Number(rate) : null;
      const filtered = allItems.filter((item) => {
        if (year && item.y !== year) return false;
        if (targetRate !== null && Math.round(parseFloat(item.r)) !== targetRate) return false;
        return true;
      });

      renderItems(container, statusEl, filtered, type, animate);
      return true;
    } catch (err) {
      if (requestId !== activeRequestId) return false;
      console.error('Failed to load ACGBM data:', err);
      if (statusEl) statusEl.textContent = '数据加载失败，请稍后重试。';
      return false;
    }
  }

  function scrollToListTitleIfAbove() {
    const listSection = document.querySelector('.movies-list');
    if (!listSection) return;
    const titleEl = listSection.querySelector('h2') || listSection;
    const topMargin = parseFloat(window.getComputedStyle(listSection).scrollMarginTop) || 0;
    const rectTop = titleEl.getBoundingClientRect().top;
    if (rectTop <= topMargin + 2) return;
    const targetY = Math.max(0, window.scrollY + rectTop - topMargin);
    window.scrollTo({
      top: Math.round(targetY),
      behavior: prefersReducedMotion() ? 'auto' : 'smooth'
    });
  }

  async function applyFilter(options) {
    const opts = options || {};
    const shouldScroll = opts.scroll !== false;
    const listSection = document.querySelector('.movies-list');
    if (!listSection) return;

    function selectInGroup(selector, value) {
      const group = listSection.querySelector(selector);
      if (!group) return;
      const target = group.querySelector(`button[data-value="${value}"]`);
      if (target) setGroupSelection(group, target);
    }

    if (opts.type !== undefined && opts.type !== null) selectInGroup('.movie-type', opts.type);
    if (opts.year !== undefined) selectInGroup('.movie-year', opts.year);
    if (opts.rate !== undefined) selectInGroup('.movie-rate', opts.rate);

    const completed = await filterMovies();
    if (shouldScroll && completed) {
      scrollToListTitleIfAbove();
    }
  }

  function initMoviesPage() {
    if (document.querySelector('.top-pick-group')) {
      expandMovie();
      expandAllMovies();
      bindTopPickFallbacks();
    }

    const listSection = document.querySelector('.movies-list');
    const container = document.getElementById('all-movies');

    const filterBtns = document.querySelectorAll('.movie-type button, .movie-year button, .movie-rate button');
    if (filterBtns.length) {
      filterBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          setGroupSelection(btn.parentElement, btn);
          filterMovies().then((completed) => {
            if (completed) scrollToListTitleIfAbove();
          });
        });
      });
    }

    const viewBtns = document.querySelectorAll('.movie-view-btn');
    if (viewBtns.length && container) {
      const toolbarEl = document.querySelector('.movie-toolbar');

      function applyViewState(nextView) {
        container.dataset.view = nextView;
        viewBtns.forEach((b) => {
          b.setAttribute('aria-pressed', String(b.dataset.view === nextView));
        });
      }

      function switchListView(nextView) {
        if (container.dataset.view === nextView) return;
        cancelActiveListAnimations();

        const cards = Array.from(container.querySelectorAll('.movie-single'));
        if (prefersReducedMotion() || typeof document.startViewTransition !== 'function' || !cards.length) {
          applyViewState(nextView);
          if (cards.length) animateCardsCascade(container);
          return;
        }

        const vh = window.innerHeight || document.documentElement.clientHeight || 860;
        let anchorCard = null;
        let anchorIdx = 0;
        for (let i = 0; i < cards.length; i += 1) {
          const r = cards[i].getBoundingClientRect();
          if (r.bottom > 48) {
            anchorCard = cards[i];
            anchorIdx = i;
            break;
          }
        }
        const wasScrolledPastToolbar = toolbarEl ? toolbarEl.getBoundingClientRect().top < -20 : false;

        const candidates = [];
        for (let i = 0; i < cards.length; i += 1) {
          const cover = cards[i].querySelector('.movie-cover-link');
          if (!cover) continue;
          const r = cover.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) continue;
          if (r.bottom > -200 && r.top < vh * 1.8) {
            candidates.push({ card: cards[i], cover, dist: Math.abs(i - anchorIdx), idx: i });
          }
        }
        candidates.sort((a, b) => a.dist - b.dist || a.idx - b.idx);
        const selected = candidates.slice(0, MAX_MORPH);
        const morphedCards = new Set();
        const tagged = [];

        selected.forEach((entry, slot) => {
          entry.cover.style.viewTransitionName = `vt-sheet-${slot}`;
          tagged.push(entry.cover);
          morphedCards.add(entry.card);
        });

        if (toolbarEl) {
          const tr = toolbarEl.getBoundingClientRect();
          if (tr.bottom > 0 && tr.top < vh) {
            toolbarEl.style.viewTransitionName = 'vt-photo-toolbar';
            tagged.push(toolbarEl);
          }
        }

        const rootEl = document.documentElement;
        rootEl.classList.add('vt-sheet-switch');

        let cleaned = false;
        const cleanup = () => {
          if (cleaned) return;
          cleaned = true;
          clearTimeout(failsafe);
          tagged.forEach((el) => { el.style.viewTransitionName = ''; });
          rootEl.classList.remove('vt-sheet-switch');
          if (activeListTransition === vt) {
            activeListTransition = null;
          }
        };

        const vt = document.startViewTransition(() => {
          applyViewState(nextView);
          if (wasScrolledPastToolbar && anchorCard) {
            anchorCard.scrollIntoView({ block: 'start', behavior: 'instant' });
            window.scrollBy(0, -28);
          }
          let riseSlot = 0;
          for (let i = 0; i < cards.length && riseSlot < MAX_RISE; i += 1) {
            const card = cards[i];
            if (morphedCards.has(card)) continue;
            const r = card.getBoundingClientRect();
            if (r.width <= 0 || r.height <= 0) continue;
            if (r.bottom > -40 && r.top < vh + 120) {
              const img = card.querySelector('img');
              if (img && img.loading === 'lazy') img.loading = 'eager';
              card.style.viewTransitionName = `vt-sheet-rise-${riseSlot}`;
              tagged.push(card);
              riseSlot += 1;
            }
          }
        });

        activeListTransition = vt;
        const failsafe = setTimeout(cleanup, 1500);
        if (vt && vt.finished) {
          vt.finished.then(cleanup, cleanup);
        } else {
          cleanup();
        }
      }

      viewBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          switchListView(btn.dataset.view === 'list' ? 'list' : 'grid');
        });
      });
    }

    if (listSection && container) {
      if (typeof IntersectionObserver === 'function') {
        initialLoadObserver = new IntersectionObserver((entries) => {
          if (hasTriggeredLoad) return;
          if (entries.some((entry) => entry.isIntersecting)) {
            filterMovies();
          }
        }, { rootMargin: '360px 0px' });
        initialLoadObserver.observe(listSection);
      } else {
        filterMovies();
      }
    }

    if (typeof window.initAcgbmStats === 'function') {
      window.initAcgbmStats();
    }
  }

  window.ACGBMData = {
    fetchTypeData,
    applyFilter
  };
  window.initMoviesPage = initMoviesPage;
})();
