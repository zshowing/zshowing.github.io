(function() {
  'use strict';

  const SLIDE_DURATION = 300;
  const slideTimers = new WeakMap();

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
    const typeMap = {
      book: { label: '书籍', action: '阅读' },
      movie: { label: '影视剧', action: '看' },
      game: { label: '游戏', action: '玩' }
    };

    const typeConfig = typeMap[type] || { label: '', action: '' };
    const typeString = typeConfig.label;
    const actionString = typeConfig.action;

    let title = year ? `${year}年${actionString}过的` : `全部${actionString}过的`;

    if (title.includes('全部')) {
      if (!rate.includes('全部')) {
        title += rate;
      }
    } else {
      title += rate;
    }

    title += typeString;
    const heading = document.querySelector('.movies-list h2');
    if (heading) {
      heading.textContent = title;
    }
  }

  function filterMovies() {
    const typeEl = document.querySelector('.movie-type .selected');
    const yearEl = document.querySelector('.movie-year .selected');
    const rateEl = document.querySelector('.movie-rate .selected');

    const type = typeEl ? typeEl.dataset.value : '';
    const year = yearEl ? yearEl.dataset.value : '';
    const rate = rateEl ? rateEl.dataset.value : '';
    const rateText = rateEl ? rateEl.textContent : '';

    const typeQuery = type ? `[data-type="${type}"]` : '';
    const yearQuery = year ? `[data-value="${year}"]` : '';
    const rateQuery = rate ? `[data-rating="${rate}.0"]` : '';

    updateMoviesListTitle(type, year, rateText);

    const selector = '.movie-single' + typeQuery + yearQuery + rateQuery;
    const matches = document.querySelectorAll(selector);

    matches.forEach((card) => {
      card.classList.remove('hide');
      const ratingEl = card.querySelector('.movie-rating:not([data-loaded="true"])');
      if (ratingEl) {
        const ratingValue = parseFloat(ratingEl.dataset.rating) || 0;
        let starHtml = '';
        for (let i = 0; i < ratingValue; i++) {
          starHtml += '<i class="fa-solid fa-star" style="color: #FFAC2D; font-size: .7em;"></i>';
        }
        ratingEl.insertAdjacentHTML('beforeend', starHtml);
        ratingEl.dataset.loaded = 'true';
      }
    });
  }

  function initMoviesPage() {
    if (document.querySelector('.movie-list')) {
      expandMovie();
      expandAllMovies();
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
          document.querySelectorAll('.movie-single').forEach((card) => card.classList.add('hide'));
          filterMovies();
        });
      });
    }
  }

  window.initMoviesPage = initMoviesPage;
})();
