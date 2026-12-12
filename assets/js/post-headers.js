(function() {
  'use strict';

  function registerPostHeaders() {
    const dateBtn = document.getElementById('sort-btn-date');
    const categoryBtn = document.getElementById('sort-btn-category');
    const allPosts = document.getElementById('all-posts');

    if (!dateBtn || !categoryBtn || !allPosts) return;

    const buttons = { date: dateBtn, category: categoryBtn };
    const defaultLabels = { date: '按时间显示', category: '按分类显示' };
    const baseUrl = allPosts.dataset.baseurl || '';
    let currentView = 'date';
    let postsCache = null;
    let headers = Array.from(allPosts.querySelectorAll('.post-group-title'));

    function getOffsetTop(el) {
      return el.getBoundingClientRect().top + window.scrollY;
    }

    function updateTabStates() {
      const isCategory = currentView === 'category';
      dateBtn.classList.toggle('is-active', !isCategory);
      dateBtn.setAttribute('aria-pressed', String(!isCategory));
      categoryBtn.classList.toggle('is-active', isCategory);
      categoryBtn.setAttribute('aria-pressed', String(isCategory));

      if (isCategory) {
        dateBtn.textContent = defaultLabels.date;
      } else {
        categoryBtn.textContent = defaultLabels.category;
      }
    }

    function updateSectionLabel() {
      const activeBtn = buttons[currentView];
      const defaultLabel = defaultLabels[currentView];
      const scrollPos = window.scrollY;

      if (getOffsetTop(allPosts) >= scrollPos) {
        activeBtn.textContent = defaultLabel;
        return;
      }

      let matched = null;
      for (let i = 0; i < headers.length; i++) {
        const thisHeader = headers[i];
        const nextHeader = headers[i + 1];
        if (getOffsetTop(thisHeader) <= scrollPos + 5) {
          if (!nextHeader || getOffsetTop(nextHeader) >= scrollPos) {
            matched = thisHeader.textContent;
          }
        }
      }

      activeBtn.textContent = matched || defaultLabel;
    }

    async function fetchPosts() {
      if (postsCache) return postsCache;
      const res = await fetch(`${baseUrl}/blog/posts.json`);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      postsCache = await res.json();
      return postsCache;
    }

    function createPostItem(post, index, isCategoryView) {
      const li = document.createElement('li');
      li.id = `index-post-${index}`;
      li.className = 'single-post';

      const dateEl = document.createElement('div');
      dateEl.className = 'date';
      if (isCategoryView) {
        dateEl.setAttribute('day', post.day || '');
        dateEl.textContent = post.ym || '';
      } else {
        dateEl.textContent = post.md || '';
      }

      const titleWrap = document.createElement('div');
      titleWrap.className = isCategoryView ? 'title title-in-category' : 'title';
      const link = document.createElement('a');
      link.href = post.url || '#';
      if (post.titlehtml) {
        link.innerHTML = post.titlehtml;
      } else {
        link.textContent = post.title || '';
      }
      titleWrap.appendChild(link);

      const descEl = document.createElement('div');
      descEl.className = isCategoryView ? 'description desc-in-category' : 'description';
      descEl.textContent = post.description || '';

      li.appendChild(dateEl);
      li.appendChild(titleWrap);
      li.appendChild(descEl);
      return li;
    }

    function buildDateView(posts) {
      const container = document.createElement('div');
      container.id = 'sort-by-date';

      const groups = new Map();
      posts.forEach((post) => {
        const year = post.year || '未知';
        if (!groups.has(year)) groups.set(year, []);
        groups.get(year).push(post);
      });

      let idx = 0;
      groups.forEach((items, year) => {
        const h2 = document.createElement('h2');
        h2.className = 'post-group-title';
        h2.id = year;
        h2.textContent = year;

        const ul = document.createElement('ul');
        items.forEach((post) => {
          ul.appendChild(createPostItem(post, idx++, false));
        });

        container.appendChild(h2);
        container.appendChild(ul);
      });

      return container;
    }

    function buildCategoryView(posts) {
      const container = document.createElement('div');
      container.id = 'sort-by-category';

      const groups = new Map();
      posts.forEach((post) => {
        const cates = Array.isArray(post.categories) ? post.categories : [];
        cates.forEach((cate) => {
          if (!cate || cate === 'blog') return;
          if (!groups.has(cate)) groups.set(cate, []);
          groups.get(cate).push(post);
        });
      });

      const sortedEntries = Array.from(groups.entries()).sort((a, b) => b[1].length - a[1].length);

      let idx = 0;
      sortedEntries.forEach(([cate, items]) => {
        const h2 = document.createElement('h2');
        h2.className = 'post-group-title';
        h2.id = cate;
        h2.textContent = cate;

        const ul = document.createElement('ul');
        items.forEach((post) => {
          ul.appendChild(createPostItem(post, idx++, true));
        });

        container.appendChild(h2);
        container.appendChild(ul);
      });

      return container;
    }

    function updateUrl(view, keepHash) {
      if (!window.history || typeof window.history.replaceState !== 'function') return;
      const url = new URL(window.location.href);
      if (view === 'category') {
        url.searchParams.set('view', 'category');
      } else {
        url.searchParams.delete('view');
      }
      if (!keepHash) {
        url.hash = '';
      }
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }

    function scrollToListTop() {
      const topOfPosts = getOffsetTop(allPosts) - 60;
      if (window.scrollY > topOfPosts) {
        window.scrollTo({
          top: Math.max(0, topOfPosts),
          behavior: prefersReducedMotion() ? 'auto' : 'smooth'
        });
      }
    }

    async function switchView(targetView, options) {
      const opts = options || {};
      if (targetView === currentView && !opts.force) {
        if (opts.scrollToId) {
          scrollToAnchor(opts.scrollToId);
        } else if (opts.scrollToTop !== false) {
          scrollToListTop();
        }
        return;
      }

      dateBtn.disabled = true;
      categoryBtn.disabled = true;

      try {
        const posts = await fetchPosts();
        const nextContent = targetView === 'category'
          ? buildCategoryView(posts)
          : buildDateView(posts);

        allPosts.textContent = '';
        allPosts.appendChild(nextContent);
        currentView = targetView;
        headers = Array.from(allPosts.querySelectorAll('.post-group-title'));
        updateTabStates();
        updateSectionLabel();

        if (!opts.skipUrlUpdate) {
          updateUrl(targetView, Boolean(opts.scrollToId));
        }

        if (opts.scrollToId) {
          scrollToAnchor(opts.scrollToId);
        } else if (opts.scrollToTop !== false) {
          scrollToListTop();
        }
      } catch (err) {
        console.error('Failed to switch blog view:', err);
        updateTabStates();
        updateSectionLabel();
      } finally {
        dateBtn.disabled = false;
        categoryBtn.disabled = false;
      }
    }

    function scrollToAnchor(id) {
      if (!id) return;
      const target = document.getElementById(id);
      if (!target) return;
      target.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      setTimeout(updateSectionLabel, 350);
    }

    function decodeHash() {
      if (!window.location.hash || window.location.hash === '#') return '';
      try {
        return decodeURIComponent(window.location.hash.slice(1));
      } catch (e) {
        return window.location.hash.slice(1);
      }
    }

    function handleInitialRoute() {
      const params = new URLSearchParams(window.location.search);
      const hash = decodeHash();

      if (hash === 'sort-by-category') {
        switchView('category', { scrollToTop: false });
        return;
      }

      if (hash && !document.getElementById(hash)) {
        switchView('category', { scrollToId: hash, skipUrlUpdate: true });
        return;
      }

      if (params.get('view') === 'category') {
        switchView('category', { scrollToId: hash || '', skipUrlUpdate: true, scrollToTop: false });
      }
    }

    dateBtn.addEventListener('click', () => switchView('date'));
    categoryBtn.addEventListener('click', () => switchView('category'));

    window.addEventListener('hashchange', () => {
      const hash = decodeHash();
      if (!hash) return;
      if (hash === 'sort-by-date') {
        switchView('date');
      } else if (hash === 'sort-by-category') {
        switchView('category');
      } else if (!document.getElementById(hash)) {
        switchView('category', { scrollToId: hash, skipUrlUpdate: true });
      }
    });

    const handleScroll = throttle(updateSectionLabel, CONFIG.SCROLL_THROTTLE);
    window.addEventListener('scroll', handleScroll, { passive: true });

    updateTabStates();
    handleInitialRoute();
  }

  window.registerPostHeaders = registerPostHeaders;
})();
