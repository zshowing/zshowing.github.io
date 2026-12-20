(function() {
  'use strict';

  const SLIDE_DURATION = 300;
  const BATCH_SIZE = 60;
  const slideTimers = new WeakMap();
  const dataCache = {};
  let activeRequestId = 0;
  let activeObserver = null;

  const TYPE_MAP = {
    book: { short: '书', label: '书籍', action: '阅读', folder: 'books', json: 'books.json' },
    movie: { short: '影', label: '影视剧', action: '看', folder: 'movies', json: 'movies.json' },
    game: { short: '游', label: '游戏', action: '玩', folder: 'games', json: 'games.json' }
  };

  function clearSlideState(el) {
    const timer = slideTimers.get(el);
    if (timer) {
      clearTimeout(timer);
      slideTimers.delete(el);
    }
  }

  function isElementOpen(el) {
    if (el.dataset.slideOpen === 'true') return true;
    if (el.dataset.slideOpen === 'false') return false;
    return window.getComputedStyle(el).display !== 'none';
  }

  function slideDown(el, onDone) {
    clearSlideState(el);
    if (isElementOpen(el)) {
      if (onDone) onDone();
      return;
    }

    el.dataset.slideOpen = 'true';
    el.style.display = 'block';

    if (prefersReducedMotion()) {
      el.style.height = '';
      el.style.overflow = '';
      el.style.transition = '';
      if (onDone) onDone();
      return;
    }

    const startHeight = el.style.height ? el.getBoundingClientRect().height : 0;
    el.style.height = 'auto';
    const targetHeight = el.scrollHeight;
    el.style.overflow = 'hidden';
    el.style.height = startHeight + 'px';
    void el.offsetHeight;
    el.style.transition = `height ${SLIDE_DURATION}ms ease`;
    el.style.height = targetHeight + 'px';

    const timer = setTimeout(() => {
      el.style.height = '';
      el.style.overflow = '';
      el.style.transition = '';
      slideTimers.delete(el);
      if (onDone) onDone();
    }, SLIDE_DURATION + 20);
    slideTimers.set(el, timer);
  }

  function slideUp(el, onDone) {
    clearSlideState(el);
    if (!isElementOpen(el)) {
      if (onDone) onDone();
      return;
    }

    el.dataset.slideOpen = 'false';

    if (prefersReducedMotion()) {
      el.style.display = 'none';
      el.style.height = '';
      el.style.overflow = '';
      el.style.transition = '';
      if (onDone) onDone();
      return;
    }

    el.style.overflow = 'hidden';
    el.style.height = el.getBoundingClientRect().height + 'px';
    void el.offsetHeight;
    el.style.transition = `height ${SLIDE_DURATION}ms ease`;
    el.style.height = '0px';

    const timer = setTimeout(() => {
      el.style.display = 'none';
      el.style.height = '';
      el.style.overflow = '';
      el.style.transition = '';
      slideTimers.delete(el);
      if (onDone) onDone();
    }, SLIDE_DURATION + 20);
    slideTimers.set(el, timer);
  }

  function syncSectionButtons(section, anyOpen) {
    if (!section) return;
    section.querySelectorAll('.expand-all-button').forEach((btn) => {
      btn.classList.toggle('movie-on', anyOpen);
      btn.textContent = anyOpen ? '收起全部详情' : '展开全部详情';
    });
  }

  function createCoverFallback(title, isLarge) {
    const box = document.createElement('div');
    box.className = isLarge ? 'movie-cover-fallback is-large' : 'movie-cover-fallback';
    box.textContent = title || '暂无封面';
    return box;
  }

  function bindTopPickFallbacks() {
    document.querySelectorAll('.movie-detail img').forEach((img) => {
      const replaceBroken = () => {
        if (!img.parentNode) return;
        const fallback = createCoverFallback(img.alt, true);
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
    document.querySelectorAll('.movie-list').forEach((list) => {
      list.addEventListener('click', (e) => {
        const trigger = e.target.closest('.movie-title, .expand-button');
        if (!trigger || !list.contains(trigger)) return;

        const li = trigger.closest('li');
        if (!li) return;

        const expandIcon = li.querySelector('.expand-button');
        const detail = li.querySelector('.movie-detail');
        if (!detail) return;

        const opening = !isElementOpen(detail);
        if (opening) {
          slideDown(detail);
          if (expandIcon) expandIcon.classList.add('open');
        } else {
          slideUp(detail);
          if (expandIcon) expandIcon.classList.remove('open');
        }

        const anyOpen = Array.from(list.querySelectorAll('.movie-detail')).some(isElementOpen);
        syncSectionButtons(list.parentElement, anyOpen);
      });
    });
  }

  function expandAllMovies() {
    document.querySelectorAll('.expand-all-button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const section = btn.parentElement;
        if (!section) return;
        const list = section.querySelector('.movie-list');
        if (!list) return;

        const details = list.querySelectorAll('.movie-detail');
        const expandIcons = list.querySelectorAll('.expand-button');
        const isExpanded = btn.classList.contains('movie-on');

        if (isExpanded) {
          expandIcons.forEach((icon) => icon.classList.remove('open'));
          details.forEach((detail) => slideUp(detail));
          syncSectionButtons(section, false);
        } else {
          expandIcons.forEach((icon) => icon.classList.add('open'));
          details.forEach((detail) => slideDown(detail));
          syncSectionButtons(section, true);
        }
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

  function buildCard(item, type, baseUrl, isMixed) {
    const config = TYPE_MAP[type];
    const card = document.createElement('div');
    card.className = 'movie-single';

    const link = document.createElement('a');
    if (item.l) {
      link.href = item.l;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    } else {
      link.href = '#';
      link.addEventListener('click', (e) => e.preventDefault());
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

    const titleEl = document.createElement('div');
    titleEl.className = 'movie-title';
    titleEl.textContent = item.t || '';

    link.appendChild(img);
    link.appendChild(titleEl);
    card.appendChild(link);

    const ratingVal = Math.round(parseFloat(item.r)) || 0;
    const ratingEl = document.createElement('div');
    ratingEl.className = 'movie-rating';
    if (ratingVal > 0) {
      ratingEl.setAttribute('aria-label', `${ratingVal} 星`);
      const svgNS = 'http://www.w3.org/2000/svg';
      for (let i = 0; i < ratingVal; i++) {
        const star = document.createElementNS(svgNS, 'svg');
        star.setAttribute('class', 'movie-star-icon');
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
    }
    card.appendChild(ratingEl);

    if (item.c) {
      const commentEl = document.createElement('div');
      commentEl.className = 'movie-comment';
      commentEl.textContent = item.c;
      card.appendChild(commentEl);
    }

    if (item.d) {
      const dateEl = document.createElement('div');
      dateEl.className = 'movie-date';
      dateEl.textContent = isMixed ? `${config.short} · ${item.d}标记` : `${item.d}标记`;
      card.appendChild(dateEl);
    }

    return card;
  }

  function renderItems(container, statusEl, items, type) {
    if (activeObserver) {
      activeObserver.disconnect();
      activeObserver = null;
    }

    container.textContent = '';

    if (items.length === 0) {
      if (statusEl) statusEl.textContent = '暂无符合条件的记录';
      return;
    }

    if (statusEl) statusEl.textContent = `共 ${items.length} 条记录`;

    const baseUrl = getBaseUrl();
    const isMixed = !type;
    let rendered = 0;

    function appendNextBatch() {
      const fragment = document.createDocumentFragment();
      const end = Math.min(rendered + BATCH_SIZE, items.length);
      for (let i = rendered; i < end; i++) {
        const item = items[i];
        fragment.appendChild(buildCard(item, item._type || type, baseUrl, isMixed));
      }
      rendered = end;

      const existingSentinel = container.querySelector('.movie-load-sentinel');
      if (existingSentinel) {
        container.insertBefore(fragment, existingSentinel);
      } else {
        container.appendChild(fragment);
      }

      if (rendered >= items.length) {
        if (existingSentinel) existingSentinel.remove();
        if (activeObserver) {
          activeObserver.disconnect();
          activeObserver = null;
        }
      }
    }

    appendNextBatch();

    if (rendered < items.length) {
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

  function ensureFilterDefaults() {
    ['.movie-type', '.movie-year', '.movie-rate'].forEach((selector) => {
      const group = document.querySelector(selector);
      if (!group || group.querySelector('a.selected')) return;
      const allLink = group.querySelector('a[data-value=""]');
      if (allLink) allLink.classList.add('selected');
    });
  }

  async function filterMovies() {
    ensureFilterDefaults();
    const typeEl = document.querySelector('.movie-type .selected');
    const yearEl = document.querySelector('.movie-year .selected');
    const rateEl = document.querySelector('.movie-rate .selected');
    const container = document.getElementById('all-movies');
    const statusEl = document.getElementById('movie-status');
    if (!container) return;

    const type = typeEl ? typeEl.dataset.value : '';
    const year = yearEl ? yearEl.dataset.value : '';
    const rate = rateEl ? rateEl.dataset.value : '';
    const rateText = rateEl ? rateEl.textContent : '';

    updateMoviesListTitle(type, year, rateText);

    const requestId = ++activeRequestId;
    if (statusEl) statusEl.textContent = '加载中...';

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
          .concat(games.map((item) => Object.assign({ _type: 'game' }, item)))
          .sort((a, b) => (b.d || '').localeCompare(a.d || ''));
      }
      if (requestId !== activeRequestId) return false;

      const targetRate = rate ? Number(rate) : null;
      const filtered = allItems.filter((item) => {
        if (year && item.y !== year) return false;
        if (targetRate !== null && Math.round(parseFloat(item.r)) !== targetRate) return false;
        return true;
      });

      renderItems(container, statusEl, filtered, type);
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
      const target = group.querySelector(`a[data-value="${value}"]`);
      if (!target) return;
      group.querySelectorAll('a.selected').forEach((el) => el.classList.remove('selected'));
      target.classList.add('selected');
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
    if (document.querySelector('.movie-list')) {
      expandMovie();
      expandAllMovies();
      bindTopPickFallbacks();
    }

    const filterLinks = document.querySelectorAll('.movie-type a, .movie-year a, .movie-rate a');
    if (filterLinks.length) {
      filterLinks.forEach((link) => {
        link.addEventListener('click', (e) => {
          e.preventDefault();
          const group = link.parentElement;
          if (group) {
            group.querySelectorAll('a.selected').forEach((el) => el.classList.remove('selected'));
          }
          link.classList.add('selected');
          filterMovies().then((completed) => {
            if (completed) scrollToListTitleIfAbove();
          });
        });
      });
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
