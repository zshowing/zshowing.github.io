(function() {
  'use strict';

  const HANDOFF_KEY = 'jon_vt_handoff';
  const HANDOFF_MAX_AGE = 2500;
  let lastClickedEl = null;
  let lastClickTime = 0;
  let edgeTouchOrigin = null;
  let lastTouchBackGestureTs = 0;

  function prefersReducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function isCoarseTouchDevice() {
    if (window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches) {
      return true;
    }
    return Boolean(
      navigator.maxTouchPoints > 0
      && window.matchMedia
      && window.matchMedia('(pointer: coarse)').matches
    );
  }

  function isRecentEdgeSwipe() {
    return lastTouchBackGestureTs > 0 && (Date.now() - lastTouchBackGestureTs) <= 1500;
  }

  document.addEventListener('touchstart', (e) => {
    const t = e.touches && e.touches[0];
    if (!t || (e.touches && e.touches.length > 1)) {
      edgeTouchOrigin = null;
      return;
    }
    const vw = window.innerWidth || document.documentElement.clientWidth || 0;
    if (t.clientX <= 48 || (vw > 0 && t.clientX >= vw - 48)) {
      edgeTouchOrigin = { x: t.clientX, y: t.clientY, ts: Date.now() };
    } else {
      edgeTouchOrigin = null;
    }
  }, { passive: true, capture: true });

  document.addEventListener('touchmove', (e) => {
    if (!edgeTouchOrigin) return;
    const t = e.touches && e.touches[0];
    if (!t) return;
    const dx = Math.abs(t.clientX - edgeTouchOrigin.x);
    const dy = Math.abs(t.clientY - edgeTouchOrigin.y);
    if (dx >= 12 && dx > dy) {
      lastTouchBackGestureTs = Date.now();
    }
  }, { passive: true, capture: true });

  document.addEventListener('touchcancel', () => {
    if (edgeTouchOrigin || isCoarseTouchDevice()) {
      lastTouchBackGestureTs = Date.now();
    }
    edgeTouchOrigin = null;
  }, { passive: true, capture: true });

  document.addEventListener('touchend', () => {
    edgeTouchOrigin = null;
  }, { passive: true, capture: true });

  function normalizePath(urlStr) {
    try {
      const u = new URL(urlStr, window.location.origin);
      if (u.origin !== window.location.origin) return '';
      let p = decodeURIComponent(u.pathname || '/');
      p = p.replace(/\/index\.html$/i, '');
      p = p.replace(/\/+$/, '') || '/';
      return p;
    } catch (e) {
      return '';
    }
  }

  function classifyRoute(path) {
    if (!path || path === '/') return 'home';
    if (path === '/blog') return 'blog-list';
    if (path.startsWith('/blog/')) return 'post';
    if (path === '/tag') return 'tag-cloud';
    if (path.startsWith('/tag/')) return 'tag-list';
    if (path === '/photo') return 'photo-list';
    if (path.startsWith('/photo/')) return 'photo-detail';
    if (path === '/project') return 'project-list';
    if (path.startsWith('/project/')) return 'project-detail';
    if (path === '/thought') return 'thought-list';
    if (path.startsWith('/thought/')) return 'thought-detail';
    return 'other';
  }

  function isInViewport(el) {
    if (!el || !el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    return rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth;
  }

  function hasVisibleTextOrMedia(el) {
    if (!el) return false;
    if (el.tagName === 'IMG') return true;
    return Boolean(el.textContent && el.textContent.trim().length > 0);
  }

  function writeHandoff(payload) {
    try {
      sessionStorage.setItem(HANDOFF_KEY, JSON.stringify(payload));
    } catch (e) {
      // ignore storage restrictions
    }
  }

  function consumeHandoff(currentToPath, activationFromPath) {
    try {
      const raw = sessionStorage.getItem(HANDOFF_KEY);
      sessionStorage.removeItem(HANDOFF_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || Date.now() - data.ts > HANDOFF_MAX_AGE) return null;
      if (activationFromPath && data.from !== activationFromPath) return null;
      if (data.to !== '*' && data.to !== currentToPath) return null;
      if (data.from === currentToPath) return null;
      return data;
    } catch (e) {
      return null;
    }
  }

  function getFreshClickedAnchor(targetPath) {
    if (!lastClickedEl || Date.now() - lastClickTime > 1500) return null;
    const anchor = lastClickedEl.closest ? lastClickedEl.closest('a[href]') : null;
    if (!anchor || !anchor.isConnected) return null;
    const anchorPath = normalizePath(anchor.href);
    if (!anchorPath) return null;
    if (targetPath && anchorPath !== targetPath) return null;
    return anchor;
  }

  function findLinkByPath(selector, targetPath) {
    const clicked = getFreshClickedAnchor(targetPath);
    if (clicked && clicked.matches(selector)) {
      return clicked;
    }
    const nodes = document.querySelectorAll(selector);
    for (let i = 0; i < nodes.length; i++) {
      if (normalizePath(nodes[i].href) === targetPath) {
        return nodes[i];
      }
    }
    return null;
  }

  function findProjectCardByPath(targetPath) {
    const clicked = getFreshClickedAnchor(targetPath);
    if (clicked) {
      const card = clicked.closest('.project-single-important, .project-single-normal');
      if (card) return card;
    }
    const links = document.querySelectorAll('.project-list a[href]');
    for (let i = 0; i < links.length; i++) {
      if (normalizePath(links[i].href) === targetPath) {
        return links[i].closest('.project-single-important, .project-single-normal');
      }
    }
    return null;
  }

  function getProjectTitleFromCard(card) {
    if (!card) return null;
    return card.querySelector('.vt-project-title-text') || card.querySelector('.project-title a[href]');
  }

  function findThoughtTitleByPath(targetPath) {
    const link = findLinkByPath('.thought-title a[href]', targetPath);
    if (!link) return null;
    return link.querySelector('.vt-thought-title-text') || link;
  }

  function findPostTitleTarget() {
    return document.querySelector('.post-title > span') || document.querySelector('.post-title');
  }

  function findPostDateTarget() {
    return document.querySelector('.post-meta .post-date .vt-date-text') || document.querySelector('.post-meta .post-date');
  }

  function tagPostDetailDesc(tracker) {
    return tagTextOrFallback(
      tracker,
      document.querySelector('.post-meta .post-desc .vt-desc-text'),
      document.querySelector('.post-meta .post-desc'),
      'vt-desc'
    );
  }

  function findTagHeadingTarget() {
    return document.querySelector('.tag h1 .vt-tag-name') || document.querySelector('.tag h1');
  }

  function findTagLinkTextByPath(selector, targetPath) {
    const link = findLinkByPath(selector, targetPath);
    if (!link) return null;
    return link.querySelector('.vt-tag-name') || link;
  }

  function findDetailHeadingTarget() {
    return document.querySelector('#main-content h1 .vt-heading-text') || document.querySelector('#main-content h1');
  }

  function findFirstPhotoTarget() {
    return document.querySelector('.photo-list .photo-item img');
  }

  function findTopNavIfSeated() {
    const nav = document.querySelector('.nav-container');
    if (!nav || !nav.isConnected) return null;
    const rect = nav.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return rect.top >= -2 && rect.bottom <= window.innerHeight ? nav : null;
  }

  const DETAIL_BLOCK_SELECTOR =
    '.post > *, .thought-content > :not(h1):not(.thought-month-group), .thought-content .thought-month-sticky, .thought-content .thought-month-entries > *';

  function clearDetailRevealMarks() {
    const marked = document.querySelectorAll('.vt-offscreen, [data-vt-delay]');
    for (let i = 0; i < marked.length; i++) {
      marked[i].classList.remove('vt-offscreen');
      marked[i].removeAttribute('data-vt-delay');
      marked[i].style.removeProperty('--vt-delay');
    }
  }

  function tagTurnRevealBlocks(toRoute, snapHeight) {
    const viewportH = Math.max(window.innerHeight || document.documentElement.clientHeight || 900, snapHeight || 0);
    const cutoffY = viewportH + 120;
    const selector = toRoute === 'photo-detail'
      ? '.photo-set-header > *, .photo-set-toolbar, .photo-list .photo-frame, .like-widget, .photo-set-nav, .photo-set-return, .giscus-wrapper, .footer'
      : '#main-content > h1, .project-detail-date, .project-content > *, .like-widget, .giscus-wrapper, .footer';
    const blocks = document.querySelectorAll(selector);
    const tagged = [];
    const MAX_SLOTS = 10;
    for (let i = 0; i < blocks.length && tagged.length < MAX_SLOTS; i++) {
      const el = blocks[i];
      const rect = el.getBoundingClientRect();
      if ((rect.width === 0 && rect.height === 0) || rect.top > cutoffY || rect.bottom < -60) {
        continue;
      }
      el.style.viewTransitionName = `vt-turn-blk-${tagged.length}`;
      tagged.push(el);
    }
    return () => {
      for (let i = 0; i < tagged.length; i++) {
        tagged[i].style.viewTransitionName = '';
      }
      tagged.length = 0;
    };
  }

  function prepareDetailEnter(rootEl) {
    clearDetailRevealMarks();
    const viewportH = window.innerHeight || document.documentElement.clientHeight || 900;
    const cutoffY = viewportH + 60;
    const blocks = document.querySelectorAll(DETAIL_BLOCK_SELECTOR);
    let thoughtIdx = 0;
    for (let i = 0; i < blocks.length; i++) {
      const el = blocks[i];
      const rect = el.getBoundingClientRect();
      if ((rect.width === 0 && rect.height === 0) || rect.top > cutoffY || rect.bottom < -60) {
        el.classList.add('vt-offscreen');
      } else if (el.closest('.thought-content')) {
        // 左侧吸顶月份与当月首日标题共享同一延迟，避免入场瞬间错位
        const isStickyMonth = el.classList.contains('thought-month-sticky');
        const delayMs = thoughtIdx <= 8
          ? thoughtIdx * 45
          : 360 + Math.min(thoughtIdx - 8, 4) * 25;
        el.style.setProperty('--vt-delay', `${delayMs}ms`);
        el.setAttribute('data-vt-delay', '1');
        if (!isStickyMonth) thoughtIdx++;
      }
    }
    rootEl.classList.remove('vt-detail-reveal');
    rootEl.classList.add('vt-detail-enter');
  }

  function startPostReveal(rootEl) {
    rootEl.classList.remove('vt-detail-enter');
    rootEl.classList.add('vt-detail-reveal');
    return setTimeout(() => {
      rootEl.classList.remove('vt-detail-reveal');
      clearDetailRevealMarks();
    }, 1000);
  }

  // 优先紧贴文本 span；若为多行折断 inline span（如带引号伪元素的长相册简介），自动回退到容器块盒
  function tagTextOrFallback(tracker, primaryEl, fallbackEl, name) {
    if (tracker.tag(primaryEl, name)) return true;
    if (fallbackEl && fallbackEl !== primaryEl) {
      return tracker.tag(fallbackEl, name);
    }
    return false;
  }

  // 博客/想法列表标题：单行紧贴链接盒；小屏折行时若外层标题容器已是块盒（如移动端双列 Grid），回退到块盒照常飞入
  function tagBlogListTitle(tracker, link) {
    if (!link) return false;
    return tagTextOrFallback(tracker, link, link.closest('.title'), 'vt-title');
  }

  function tagThoughtListTitle(tracker, targetPath) {
    const primary = findThoughtTitleByPath(targetPath);
    if (!primary) return false;
    return tagTextOrFallback(tracker, primary, primary.closest('.thought-title'), 'vt-title');
  }

  function makeTagTracker() {
    const assigned = [];
    const usedNames = new Set();

    function tag(el, name) {
      if (!el || usedNames.has(name) || !hasVisibleTextOrMedia(el) || !isInViewport(el)) {
        return false;
      }

      // view-transition-name 需要原子盒；若为单行 inline 元素则临时升为 inline-block（0 偏移），多行折断则优雅降级
      const computedDisplay = window.getComputedStyle(el).display;
      let restoreDisplay = null;
      if (computedDisplay === 'inline') {
        if (el.getClientRects().length > 1) return false;
        restoreDisplay = el.style.display;
        el.style.display = 'inline-block';
      }

      el.style.viewTransitionName = name;
      usedNames.add(name);
      assigned.push({ el, restoreDisplay });
      return true;
    }

    function cleanup() {
      for (let i = 0; i < assigned.length; i++) {
        const entry = assigned[i];
        entry.el.style.viewTransitionName = '';
        if (entry.restoreDisplay !== null) {
          entry.el.style.display = entry.restoreDisplay;
        }
      }
      assigned.length = 0;
      usedNames.clear();
    }

    return { tag, cleanup };
  }

  // 记录最近点击的元素，同时兼容 Safari 18.x（无 e.activation）与多分类重复列表
  document.addEventListener('click', (e) => {
    lastClickedEl = e.target;
    lastClickTime = Date.now();
  }, true);

  // 离场页：在浏览器截取旧快照前，为对应标题/日期/简介/封面图挂上共享 view-transition-name
  window.addEventListener('pageswap', (e) => {
    if (!e.viewTransition || prefersReducedMotion()) return;
    if (e.activation && e.activation.navigationType === 'reload') return;

    const isTraverse = Boolean(
      (e.activation && e.activation.navigationType === 'traverse')
      || (!e.activation && !getFreshClickedAnchor(''))
    );
    if (isTraverse && (isCoarseTouchDevice() || isRecentEdgeSwipe())) {
      return;
    }

    const fromPath = (e.activation && e.activation.from)
      ? normalizePath(e.activation.from.url)
      : normalizePath(window.location.href);

    let toPath = (e.activation && e.activation.entry)
      ? normalizePath(e.activation.entry.url)
      : '';

    if (!toPath) {
      const clicked = getFreshClickedAnchor('');
      if (clicked) {
        toPath = normalizePath(clicked.href);
      }
    }

    if (!fromPath || (toPath && fromPath === toPath)) return;

    const fromRoute = classifyRoute(fromPath);
    const toRoute = toPath ? classifyRoute(toPath) : 'unknown';

    const tracker = makeTagTracker();
    let hasTitle = false;
    let hasDate = false;
    let hasDesc = false;
    let hasCover = false;
    let hasTag = false;

    // 1. 日志列表 / 标签页 / 首页近期日志 -> 日志详情（区分从标签页点击文章 vs 从标签页后退回带标签的文章）
    if ((fromRoute === 'blog-list' || fromRoute === 'tag-list' || fromRoute === 'home') && toRoute === 'post') {
      if (fromRoute === 'home') {
        const homePostLink = findLinkByPath('.home-pulse-post-link', toPath);
        if (homePostLink) {
          hasTitle = tracker.tag(homePostLink.querySelector('.vt-home-title') || homePostLink, 'vt-title');
          hasDate = tracker.tag(homePostLink.querySelector('.vt-date-text'), 'vt-date');
        }
      } else {
        const clickedPost = getFreshClickedAnchor(toPath);
        const isPostClick = fromRoute === 'blog-list' || Boolean(clickedPost && clickedPost.matches('.single-post .title a[href]'));
        if (isPostClick) {
          const link = findLinkByPath('.single-post .title a[href]', toPath);
          if (link) {
            const row = link.closest('.single-post');
            hasTitle = tagBlogListTitle(tracker, link);
            if (row) {
              hasDate = tracker.tag(row.querySelector('.date'), 'vt-date');
              hasDesc = tagTextOrFallback(
                tracker,
                row.querySelector('.description .vt-desc-text'),
                row.querySelector('.description'),
                'vt-desc'
              );
            }
          }
        } else {
          hasTag = tracker.tag(findTagHeadingTarget(), 'vt-tag');
        }
      }
    }
    // 1b. 标签云 (/tag/) -> 标签详情页 (/tag/xxx/)
    else if (fromRoute === 'tag-cloud' && toRoute === 'tag-list') {
      hasTag = tracker.tag(findTagLinkTextByPath('.tag-cloud a[href]', toPath), 'vt-tag');
    }
    // 1c. 标签详情页 (/tag/xxx/) -> 标签云 (/tag/) 或 Safari 18.x 浏览器后退
    else if (fromRoute === 'tag-list' && (toRoute === 'tag-cloud' || toRoute === 'unknown')) {
      hasTag = tracker.tag(findTagHeadingTarget(), 'vt-tag');
    }
    // 2. 日志详情 -> 日志列表 / 标签页 / 首页（点击文末标签跳标签页 vs 浏览器后退回列表或首页）
    else if (fromRoute === 'post' && (toRoute === 'blog-list' || toRoute === 'tag-list' || toRoute === 'home' || toRoute === 'unknown')) {
      const clickedTag = toRoute === 'tag-list' ? getFreshClickedAnchor(toPath) : null;
      if (clickedTag && clickedTag.matches('.post-tags a[href]')) {
        hasTag = tracker.tag(clickedTag.querySelector('.vt-tag-name') || clickedTag, 'vt-tag');
      } else {
        hasTitle = tracker.tag(findPostTitleTarget(), 'vt-title');
        hasDate = tracker.tag(findPostDateTarget(), 'vt-date');
        hasDesc = tagPostDetailDesc(tracker);
      }
    }
    // 3. 日志详情 -> 另一篇日志（上下篇导航 / 系列文章卡片：标题 + 日期）
    else if (fromRoute === 'post' && toRoute === 'post') {
      const navLink = findLinkByPath('.post-nav a[href]', toPath);
      if (navLink) {
        hasTitle = tracker.tag(navLink.querySelector('.post-nav-title') || navLink, 'vt-title');
        hasDate = tracker.tag(navLink.querySelector('.post-nav-date'), 'vt-date');
      } else {
        const seriesLink = findLinkByPath('.post-series a[href]', toPath);
        if (seriesLink) {
          hasTitle = tracker.tag(seriesLink, 'vt-title');
          const seriesRow = seriesLink.closest('li');
          if (seriesRow) {
            hasDate = tracker.tag(seriesRow.querySelector('.post-date'), 'vt-date');
          }
        }
      }
    }
    // 4. 日常想法列表 -> 日常想法详情
    else if (fromRoute === 'thought-list' && toRoute === 'thought-detail') {
      hasTitle = tagThoughtListTitle(tracker, toPath);
    }
    // 9. 日常想法详情 -> 另一篇日常想法（文末上一篇/下一篇导航）
    else if (fromRoute === 'thought-detail' && toRoute === 'thought-detail') {
      const navLink = findLinkByPath('.post-nav a[href]', toPath);
      if (navLink) {
        hasTitle = tracker.tag(navLink.querySelector('.post-nav-title') || navLink, 'vt-title');
      }
    }
    // 10. 日常想法详情 -> 日常想法列表（含 Safari 18.x 浏览器后退）
    else if (fromRoute === 'thought-detail' && (toRoute === 'thought-list' || toRoute === 'unknown')) {
      hasTitle = tracker.tag(findDetailHeadingTarget(), 'vt-title');
    }

    if (hasTitle || hasDate || hasDesc || hasCover || hasTag) {
      const hasNav = tracker.tag(findTopNavIfSeated(), 'vt-nav');
      writeHandoff({
        from: fromPath,
        to: toPath || '*',
        hasTitle,
        hasDate,
        hasDesc,
        hasCover,
        hasTag,
        hasNav,
        ts: Date.now()
      });
      e.viewTransition.finished.finally(tracker.cleanup);
    } else {
      tracker.cleanup();
    }
  });

  // 入场页：在浏览器截取新快照前，把新页面对应的目标元素与离场元素配对
  window.addEventListener('pagereveal', (e) => {
    if (!e.viewTransition || prefersReducedMotion()) return;

    const activation = window.navigation && window.navigation.activation ? window.navigation.activation : null;
    if (activation && activation.navigationType === 'reload') return;
    if (activation && activation.navigationType === 'traverse' && (isCoarseTouchDevice() || isRecentEdgeSwipe())) {
      try { sessionStorage.removeItem(HANDOFF_KEY); } catch (err) {}
      return;
    }

    const toPath = (activation && activation.entry)
      ? normalizePath(activation.entry.url)
      : normalizePath(window.location.href);

    const activationFromPath = (activation && activation.from)
      ? normalizePath(activation.from.url)
      : '';

    const handoff = consumeHandoff(toPath, activationFromPath);
    if (!handoff) return;

    const fromPath = handoff.from;
    const fromRoute = classifyRoute(fromPath);
    const toRoute = classifyRoute(toPath);
    const tracker = makeTagTracker();
    let isDetailEnter = false;

    // 列表 / 标签 / 首页 / 上一篇 -> 日志详情
    if (toRoute === 'post' && (fromRoute === 'blog-list' || fromRoute === 'tag-list' || fromRoute === 'home' || fromRoute === 'post')) {
      if (fromRoute === 'tag-list' && handoff.hasTag) {
        tracker.tag(findTagLinkTextByPath('.post-tags a[href]', fromPath), 'vt-tag');
      } else {
        const matchedTitle = handoff.hasTitle && tracker.tag(findPostTitleTarget(), 'vt-title');
        const matchedDate = handoff.hasDate && tracker.tag(findPostDateTarget(), 'vt-date');
        const matchedDesc = handoff.hasDesc && tagPostDetailDesc(tracker);
        if (matchedTitle || matchedDate || matchedDesc) {
          isDetailEnter = true;
          tracker.tag(document.querySelector('.post-meta'), 'vt-meta');
        }
      }
    }
    // 标签云 / 日志底部标签 -> 标签详情页
    else if (toRoute === 'tag-list' && (fromRoute === 'tag-cloud' || fromRoute === 'post') && handoff.hasTag) {
      tracker.tag(findTagHeadingTarget(), 'vt-tag');
    }
    // 标签详情页 -> 标签云
    else if (fromRoute === 'tag-list' && toRoute === 'tag-cloud' && handoff.hasTag) {
      tracker.tag(findTagLinkTextByPath('.tag-cloud a[href]', fromPath), 'vt-tag');
    }
    // 日志详情 -> 日志列表 / 标签页
    else if (fromRoute === 'post' && (toRoute === 'blog-list' || toRoute === 'tag-list')) {
      const link = findLinkByPath('.single-post .title a[href]', fromPath);
      if (link) {
        const row = link.closest('.single-post');
        if (handoff.hasTitle) tagBlogListTitle(tracker, link);
        if (row) {
          if (handoff.hasDate) tracker.tag(row.querySelector('.date'), 'vt-date');
          if (handoff.hasDesc) {
            tagTextOrFallback(
              tracker,
              row.querySelector('.description .vt-desc-text'),
              row.querySelector('.description'),
              'vt-desc'
            );
          }
        }
      }
    }
    // 日志详情 -> 首页近期日志
    else if (fromRoute === 'post' && toRoute === 'home') {
      const homePostLink = findLinkByPath('.home-pulse-post-link', fromPath);
      if (homePostLink) {
        if (handoff.hasTitle) tracker.tag(homePostLink.querySelector('.vt-home-title') || homePostLink, 'vt-title');
        if (handoff.hasDate) tracker.tag(homePostLink.querySelector('.vt-date-text'), 'vt-date');
      }
    }
    // 日常想法列表 / 上下篇 -> 日常想法详情
    else if ((fromRoute === 'thought-list' || fromRoute === 'thought-detail') && toRoute === 'thought-detail' && handoff.hasTitle) {
      tracker.tag(findDetailHeadingTarget(), 'vt-title');
    }
    // 日常想法详情 -> 日常想法列表
    else if (fromRoute === 'thought-detail' && toRoute === 'thought-list' && handoff.hasTitle) {
      tagThoughtListTitle(tracker, fromPath);
    }

    if (isDetailEnter || handoff.hasNav) {
      tracker.tag(findTopNavIfSeated(), 'vt-nav');
    }

    if (isDetailEnter) {
      const rootEl = document.documentElement;
      prepareDetailEnter(rootEl);
      let revealed = false;
      let revealCleanupTimer = 0;
      const runReveal = () => {
        if (revealed) return;
        revealed = true;
        clearTimeout(failsafeTimer);
        tracker.cleanup();
        revealCleanupTimer = startPostReveal(rootEl);
      };
      const failsafeTimer = setTimeout(runReveal, 600);
      e.viewTransition.finished.finally(runReveal);
      window.addEventListener('pagehide', () => {
        clearTimeout(failsafeTimer);
        clearTimeout(revealCleanupTimer);
        rootEl.classList.remove('vt-detail-enter', 'vt-detail-reveal');
        clearDetailRevealMarks();
      }, { once: true });
    } else {
      e.viewTransition.finished.finally(tracker.cleanup);
    }
  });

  // ============================================================================
  // 同文档软路由（Mini ClientRouter）：针对日志与日常想法列表 ↔ 详情 / 上下篇启用
  // 悬停预取 HTML + 样式 + 脚本 → 点击零等待在同文档内 document.startViewTransition()
  // ============================================================================
  (function initSectionSpaRouter() {
    const supportsSpa = typeof document.startViewTransition === 'function'
      && typeof window.DOMParser === 'function'
      && typeof window.fetch === 'function'
      && window.history
      && typeof window.history.pushState === 'function';

    if (!supportsSpa) return;

    const ASSET_FILE_RE = /\.(json|xml|txt|rss|pdf|zip|png|jpe?g|webp|gif|svg|css|js|ico)$/i;
    const PAGE_CSS_RE = /\/assets\/css\/(blog-list|post|code|thought-list|thought|photo-list|photo-set|project-list|project)\.css(?:\?|$)/;
    const MAX_HTML_CACHE = 24;
    const HOVER_PREFETCH_MS = 60;
    const PHOTO_VT_CLASSES = [
      'vt-photo-turn-forward',
      'vt-photo-turn-back'
    ];

    const htmlCache = new Map();
    const cssLoadMap = new Map();
    const scriptLoadMap = new Map();
    const scrollByKey = new Map();
    const preloadedRoutes = new Set();

    let currentHref = window.location.href;
    let currentPath = normalizePath(currentHref);
    let currentPageKey = window.location.pathname + window.location.search;
    let activeTransition = null;
    let activeRevealTimer = 0;
    let activeGiscusTimer = 0;
    let activePageCreaseEl = null;
    let activeTurnBlocksCleanup = null;
    let lastTurnSign = 0;
    let parkedBlogPostcardEl = null;
    let parkedThoughtPostcardEl = null;
    let navToken = 0;
    let hoverTimer = null;
    let pendingHoverHref = '';

    function getSpaSection(route) {
      if (route === 'blog-list' || route === 'post') return 'blog';
      if (route === 'thought-list' || route === 'thought-detail') return 'thought';
      if (route === 'photo-list' || route === 'photo-detail') return 'photo';
      if (route === 'project-list' || route === 'project-detail') return 'project';
      return '';
    }

    function clearPhotoVtClasses(rootEl) {
      PHOTO_VT_CLASSES.forEach((cls) => rootEl.classList.remove(cls));
      rootEl.style.removeProperty('--vt-turn-clip-from');
      rootEl.style.removeProperty('--vt-turn-clip-to');
      rootEl.style.removeProperty('--vt-crease-x-from');
      rootEl.style.removeProperty('--vt-crease-x-to');
      rootEl.style.removeProperty('--vt-crease-rot');
      if (activePageCreaseEl && activePageCreaseEl.parentNode) {
        activePageCreaseEl.remove();
      }
      activePageCreaseEl = null;
      if (typeof activeTurnBlocksCleanup === 'function') {
        activeTurnBlocksCleanup();
        activeTurnBlocksCleanup = null;
      }
    }

    function applyRandomPageTurnGeometry(rootEl, creaseEl) {
      const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
      const creaseH = creaseEl ? creaseEl.getBoundingClientRect().height : 0;
      const vh = Math.max(window.innerHeight || document.documentElement.clientHeight || 900, creaseH);
      const isNarrow = vw < 600;
      const minDeg = isNarrow ? 4 : 5.5;
      const maxDeg = isNarrow ? 8.5 : 11.5;
      const mag = minDeg + Math.random() * (maxDeg - minDeg);
      const sign = lastTurnSign !== 0 && Math.random() < 0.7
        ? -lastTurnSign
        : (Math.random() < 0.5 ? 1 : -1);
      lastTurnSign = sign;
      const deg = sign * mag;
      const rad = (deg * Math.PI) / 180;

      const dxHalf = (vh / 2) * Math.tan(rad);
      const absDx = Math.abs(dxHalf);

      const xMidStart = vw + absDx + 80;
      const xMidEnd = -absDx - 48;
      const xTop0 = (xMidStart - dxHalf).toFixed(1);
      const xBot0 = (xMidStart + dxHalf).toFixed(1);
      const xTop1 = (xMidEnd - dxHalf).toFixed(1);
      const xBot1 = (xMidEnd + dxHalf).toFixed(1);

      // 纵坐标使用 0% / 100% 紧贴快照自身真实高度（兼容 iOS Safari 动态地址栏 lvh/dvh 高度差，底部绝不裁空）
      rootEl.style.setProperty(
        '--vt-turn-clip-from',
        `polygon(${xTop0}px 0%, 200% 0%, 200% 100%, ${xBot0}px 100%)`
      );
      rootEl.style.setProperty(
        '--vt-turn-clip-to',
        `polygon(${xTop1}px 0%, 200% 0%, 200% 100%, ${xBot1}px 100%)`
      );
      // 折痕中心脊线位于 .vt-page-crease 左侧 73px 处，与 polygon 斜线像素级重合
      rootEl.style.setProperty('--vt-crease-x-from', `${(xMidStart - 73).toFixed(1)}px`);
      rootEl.style.setProperty('--vt-crease-x-to', `${(xMidEnd - 73).toFixed(1)}px`);
      rootEl.style.setProperty('--vt-crease-rot', `${(-deg).toFixed(2)}deg`);
    }

    function mountPhotoPageCrease() {
      if (activePageCreaseEl && activePageCreaseEl.parentNode) {
        activePageCreaseEl.remove();
      }
      const el = document.createElement('div');
      el.className = 'vt-page-crease';
      el.setAttribute('aria-hidden', 'true');
      document.body.appendChild(el);
      activePageCreaseEl = el;
      return el;
    }

    function parseEligibleSpaUrl(rawHref, expectedSection) {
      if (!rawHref) return null;
      let u;
      try {
        u = new URL(rawHref, window.location.href);
      } catch (e) {
        return null;
      }
      if (u.origin !== window.location.origin) return null;
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      if (ASSET_FILE_RE.test(u.pathname)) return null;
      const route = classifyRoute(normalizePath(u.href));
      const section = getSpaSection(route);
      if (!section) return null;
      if (expectedSection && section !== expectedSection) return null;
      return { url: u, path: normalizePath(u.href), route, section };
    }

    function getAssetQuery() {
      const link = document.querySelector('link[rel="stylesheet"][href*="/assets/css/styles.css"]');
      if (!link) return '';
      const href = link.getAttribute('href') || '';
      const idx = href.indexOf('?');
      return idx >= 0 ? href.slice(idx) : '';
    }

    function getUrlPathname(urlStr) {
      try {
        return new URL(urlStr, window.location.origin).pathname;
      } catch (e) {
        return '';
      }
    }

    function recordInitialScripts() {
      document.querySelectorAll('script[src]').forEach((s) => {
        const p = getUrlPathname(s.getAttribute('src') || '');
        if (p) scriptLoadMap.set(p, Promise.resolve());
      });
    }

    function ensureScript(src) {
      const path = getUrlPathname(src);
      if (!path) return Promise.resolve();
      if (scriptLoadMap.has(path)) return scriptLoadMap.get(path);

      const existing = Array.from(document.querySelectorAll('script[src]')).find(
        (s) => getUrlPathname(s.getAttribute('src') || '') === path
      );
      if (existing) {
        const resolved = Promise.resolve();
        scriptLoadMap.set(path, resolved);
        return resolved;
      }

      const promise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.async = false;
        script.onload = () => resolve();
        script.onerror = () => {
          scriptLoadMap.delete(path);
          reject(new Error('Failed to load script: ' + src));
        };
        document.head.appendChild(script);
      });
      scriptLoadMap.set(path, promise);
      return promise;
    }

    function ensurePageCss(href) {
      const path = getUrlPathname(href);
      if (!path) return Promise.resolve(null);

      const existing = Array.from(document.head.querySelectorAll('link[rel="stylesheet"]')).find(
        (l) => getUrlPathname(l.getAttribute('href') || '') === path
      );
      if (existing) {
        if (existing.sheet || existing.dataset.vtCssLoaded === '1') {
          existing.dataset.vtCssLoaded = '1';
          return Promise.resolve(existing);
        }
        if (cssLoadMap.has(path)) return cssLoadMap.get(path);
      }

      if (cssLoadMap.has(path)) return cssLoadMap.get(path);

      const link = existing || document.createElement('link');
      if (!existing) {
        link.rel = 'stylesheet';
        link.href = href;
        // 以 media="not all" 后台加载解析，避免提前污染旧页面样式，待 startViewTransition 内同步翻转为 all
        link.media = 'not all';
        link.dataset.vtManagedCss = '1';
      }

      const promise = new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          link.dataset.vtCssLoaded = '1';
          resolve(link);
        };
        const timer = setTimeout(finish, 2500);
        link.addEventListener('load', finish, { once: true });
        link.addEventListener('error', finish, { once: true });
        if (!existing) {
          const printLink = document.head.querySelector('link[rel="stylesheet"][media="print"]');
          if (printLink) {
            document.head.insertBefore(link, printLink);
          } else {
            document.head.appendChild(link);
          }
        }
      });

      cssLoadMap.set(path, promise);
      return promise;
    }

    function fetchBlogHtml(urlObj) {
      const key = normalizePath(urlObj.href);
      if (!key) return Promise.reject(new Error('Invalid URL'));
      const cached = htmlCache.get(key);
      if (cached) return cached;

      const fetchUrl = urlObj.origin + urlObj.pathname;
      const promise = window.fetch(fetchUrl, {
        credentials: 'same-origin',
        headers: { Accept: 'text/html,application/xhtml+xml' }
      })
        .then((res) => {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.text();
        })
        .catch((err) => {
          htmlCache.delete(key);
          throw err;
        });

      if (htmlCache.size >= MAX_HTML_CACHE) {
        const oldestKey = htmlCache.keys().next().value;
        htmlCache.delete(oldestKey);
      }
      htmlCache.set(key, promise);
      return promise;
    }

    function ensureRouteScripts(route) {
      const q = getAssetQuery();
      if (route === 'post') {
        return Promise.all([
          ensureScript('/assets/js/image-slider.js' + q),
          ensureScript('/assets/js/content-media.js' + q),
          ensureScript('/assets/js/post-toc.js' + q),
          ensureScript('/assets/js/post-likes.js' + q)
        ]);
      }
      if (route === 'blog-list') {
        const tasks = [ensureScript('/assets/js/post-headers.js' + q)];
        if (!parkedBlogPostcardEl && !document.getElementById('image-container')) {
          tasks.push(
            ensureScript('/assets/js/data/home-photos.js' + q)
              .then(() => ensureScript('/assets/js/home-postcard.js' + q))
          );
        }
        return Promise.all(tasks);
      }
      if (route === 'thought-detail') {
        return Promise.all([
          ensureScript('/assets/js/image-slider.js' + q),
          ensureScript('/assets/js/content-media.js' + q),
          ensureScript('/assets/js/post-likes.js' + q)
        ]);
      }
      if (route === 'thought-list') {
        if (!parkedThoughtPostcardEl && !document.getElementById('thought-postcard-card')) {
          return ensureScript('/assets/js/thought-postcard.js' + q);
        }
        return Promise.resolve();
      }
      if (route === 'photo-detail') {
        return Promise.all([
          ensureScript('/assets/js/photo-lightbox.js' + q),
          ensureScript('/assets/js/post-likes.js' + q)
        ]);
      }
      if (route === 'project-detail') {
        return Promise.all([
          ensureScript('/assets/js/image-slider.js' + q),
          ensureScript('/assets/js/content-media.js' + q),
          ensureScript('/assets/js/post-likes.js' + q)
        ]);
      }
      return Promise.resolve();
    }

    function preloadForRoute(route) {
      if (preloadedRoutes.has(route)) return;
      const q = getAssetQuery();
      const cssByRoute = {
        'post': '/assets/css/post.css',
        'blog-list': '/assets/css/blog-list.css',
        'thought-detail': '/assets/css/thought.css',
        'thought-list': '/assets/css/thought-list.css',
        'photo-detail': '/assets/css/photo-set.css',
        'photo-list': '/assets/css/photo-list.css',
        'project-detail': '/assets/css/project.css',
        'project-list': '/assets/css/project-list.css'
      };
      const cssPath = cssByRoute[route];
      if (!cssPath) return;
      preloadedRoutes.add(route);
      ensurePageCss(cssPath + q).catch(() => {});
      ensureRouteScripts(route).catch(() => {});
    }

    function preparePageStylesheets(newDoc) {
      const requiredHrefs = [];
      const seenPaths = new Set();
      newDoc.querySelectorAll('link[rel="stylesheet"]').forEach((l) => {
        const href = l.getAttribute('href') || '';
        if (!PAGE_CSS_RE.test(href)) return;
        const p = getUrlPathname(href);
        if (p && !seenPaths.has(p)) {
          seenPaths.add(p);
          requiredHrefs.push(href);
        }
      });

      return Promise.all(requiredHrefs.map((href) => ensurePageCss(href))).then(() => {
        return function applyStyles() {
          document.head.querySelectorAll('link[rel="stylesheet"]').forEach((l) => {
            const href = l.getAttribute('href') || '';
            if (!PAGE_CSS_RE.test(href)) return;
            const p = getUrlPathname(href);
            l.media = seenPaths.has(p) ? 'all' : 'not all';
          });
        };
      });
    }

    function teardownCurrentPage() {
      if (typeof window.releaseHashAnchorLock === 'function') window.releaseHashAnchorLock();
      if (typeof window.hideLinkPreview === 'function') window.hideLinkPreview();
      if (typeof window.destroyPostToc === 'function') window.destroyPostToc();
      if (typeof window.destroyPostHeaders === 'function') window.destroyPostHeaders();
      if (typeof window.destroyContentMedia === 'function') window.destroyContentMedia();
      if (typeof window.destroyAllSliders === 'function') window.destroyAllSliders();
      if (typeof window.destroyPostLikes === 'function') window.destroyPostLikes();
      if (typeof window.destroyPhotoSetPage === 'function') window.destroyPhotoSetPage();
      if (typeof window.destroyPhotoHeroCarousel === 'function') window.destroyPhotoHeroCarousel();

      const navList = document.getElementById('nav-list');
      const menuBtn = document.getElementById('menu-button');
      if (navList && navList.classList.contains('active')) {
        navList.classList.remove('active');
        if (menuBtn) {
          menuBtn.classList.remove('is-open');
          menuBtn.setAttribute('aria-expanded', 'false');
        }
      }
    }

    function mountGiscusInPage() {
      const wrapper = document.getElementById('giscus-wrapper');
      if (!wrapper || wrapper.dataset.loaded === '1') return;
      wrapper.dataset.loaded = '1';
      const isDark = document.documentElement.dataset.theme === 'dark';
      const script = document.createElement('script');
      script.src = 'https://giscus.app/client.js';
      script.setAttribute('data-repo', 'zshowing/zshowing.github.io');
      script.setAttribute('data-repo-id', 'MDEwOlJlcG9zaXRvcnk2ODMxMDU3Mw==');
      script.setAttribute('data-category', 'Announcements');
      script.setAttribute('data-category-id', 'DIC_kwDOBBJWLc4CUkLK');
      script.setAttribute('data-mapping', 'pathname');
      script.setAttribute('data-strict', '0');
      script.setAttribute('data-reactions-enabled', '0');
      script.setAttribute('data-emit-metadata', '0');
      script.setAttribute('data-input-position', 'top');
      script.setAttribute('data-theme', isDark ? 'noborder_dark' : 'light');
      script.setAttribute('data-lang', 'zh-CN');
      script.setAttribute('data-loading', 'lazy');
      script.crossOrigin = 'anonymous';
      script.async = true;
      wrapper.appendChild(script);
    }

    function syncHeadMetadata(newDoc) {
      if (newDoc.title) {
        document.title = newDoc.title;
      }
      const newDesc = newDoc.querySelector('meta[name="description"]');
      const curDesc = document.querySelector('meta[name="description"]');
      if (newDesc && curDesc) {
        curDesc.setAttribute('content', newDesc.getAttribute('content') || '');
      }
      const newCanon = newDoc.querySelector('link[rel="canonical"]');
      const curCanon = document.querySelector('link[rel="canonical"]');
      if (newCanon && curCanon) {
        curCanon.setAttribute('href', newCanon.getAttribute('href') || '');
      }
    }

    function trackVirtualPageView() {
      if (typeof window.gtag !== 'function') return;
      try {
        if (localStorage.getItem('jon_ga_optout') === '1') return;
      } catch (e) {}
      try {
        window.gtag('event', 'page_view', {
          page_title: document.title,
          page_location: window.location.href,
          page_path: window.location.pathname + window.location.search
        });
      } catch (e) {}
    }

    function saveCurrentScrollState() {
      currentPageKey = window.location.pathname + window.location.search;
      const y = window.scrollY;
      scrollByKey.set(currentPageKey, y);
      try {
        const prevState = (window.history.state && typeof window.history.state === 'object')
          ? window.history.state
          : {};
        window.history.replaceState(
          Object.assign({}, prevState, { vtBlogSpa: true, scrollY: y }),
          ''
        );
      } catch (e) {
        // ignore history state restrictions
      }
    }

    function tagOutgoingElements(tracker, fromRoute, toRoute, toPath, opts, targetUrl) {
      let hasTitle = false;
      let hasDate = false;
      let hasDesc = false;
      let hasCover = false;
      let coverSrc = '';
      const isPopstate = Boolean(opts && opts.isPopstate);
      const hasHash = Boolean(targetUrl && targetUrl.hash && targetUrl.hash.length > 1);
      const fromThoughtCard = Boolean(opts && opts.clickedEl && opts.clickedEl.closest && opts.clickedEl.closest('#thought-postcard-card'));

      if (fromRoute === 'blog-list' && toRoute === 'post') {
        const link = findLinkByPath('.single-post .title a[href]', toPath);
        if (link) {
          const row = link.closest('.single-post');
          hasTitle = tagBlogListTitle(tracker, link);
          if (row) {
            hasDate = tracker.tag(row.querySelector('.date'), 'vt-date');
            hasDesc = tagTextOrFallback(
              tracker,
              row.querySelector('.description .vt-desc-text'),
              row.querySelector('.description'),
              'vt-desc'
            );
          }
        }
      } else if (fromRoute === 'post' && toRoute === 'blog-list') {
        hasTitle = tracker.tag(findPostTitleTarget(), 'vt-title');
        hasDate = tracker.tag(findPostDateTarget(), 'vt-date');
        hasDesc = tagPostDetailDesc(tracker);
      } else if (fromRoute === 'post' && toRoute === 'post') {
        if (!isPopstate) {
          const navLink = findLinkByPath('.post-nav a[href]', toPath);
          if (navLink) {
            hasTitle = tracker.tag(navLink.querySelector('.post-nav-title') || navLink, 'vt-title');
            hasDate = tracker.tag(navLink.querySelector('.post-nav-date'), 'vt-date');
          } else {
            const seriesLink = findLinkByPath('.post-series a[href]', toPath);
            if (seriesLink) {
              hasTitle = tracker.tag(seriesLink, 'vt-title');
              const seriesRow = seriesLink.closest('li');
              if (seriesRow) {
                hasDate = tracker.tag(seriesRow.querySelector('.post-date'), 'vt-date');
              }
            }
          }
        } else {
          hasTitle = tracker.tag(findPostTitleTarget(), 'vt-title');
          hasDate = tracker.tag(findPostDateTarget(), 'vt-date');
        }
      } else if (fromRoute === 'thought-list' && toRoute === 'thought-detail') {
        if (!hasHash && !fromThoughtCard) {
          hasTitle = tagThoughtListTitle(tracker, toPath);
        }
      } else if (fromRoute === 'thought-detail' && toRoute === 'thought-list') {
        hasTitle = tracker.tag(findDetailHeadingTarget(), 'vt-title');
      } else if (fromRoute === 'thought-detail' && toRoute === 'thought-detail') {
        if (!isPopstate) {
          const navLink = findLinkByPath('.post-nav a[href]', toPath);
          if (navLink) {
            hasTitle = tracker.tag(navLink.querySelector('.post-nav-title') || navLink, 'vt-title');
          }
        } else {
          hasTitle = tracker.tag(findDetailHeadingTarget(), 'vt-title');
        }
      }

      const hasNav = (hasTitle || hasDate || hasDesc)
        ? tracker.tag(findTopNavIfSeated(), 'vt-nav')
        : false;
      return { hasTitle, hasDate, hasDesc, hasNav };
    }

    function resolvePhotoTurnMode(fromRoute, toRoute, opts) {
      if ((fromRoute === 'photo-list' && toRoute === 'photo-detail')
        || (fromRoute === 'project-list' && toRoute === 'project-detail')) {
        return 'turn-forward';
      }
      if ((fromRoute === 'photo-detail' && toRoute === 'photo-list')
        || (fromRoute === 'project-detail' && toRoute === 'project-list')) {
        return 'turn-back';
      }
      if ((fromRoute === 'photo-detail' && toRoute === 'photo-detail')
        || (fromRoute === 'project-detail' && toRoute === 'project-detail')) {
        const clickedEl = opts && opts.clickedEl;
        const isPrevClick = Boolean(clickedEl && clickedEl.closest && clickedEl.closest('.post-nav-prev'));
        return (opts && opts.isPopstate) || isPrevClick ? 'turn-back' : 'turn-forward';
      }
      return '';
    }

    function tagIncomingElements(tracker, fromRoute, toRoute, fromPath, flags) {
      let isDetailEnter = false;

      if (toRoute === 'post') {
        const matchedTitle = flags.hasTitle && tracker.tag(findPostTitleTarget(), 'vt-title');
        const matchedDate = flags.hasDate && tracker.tag(findPostDateTarget(), 'vt-date');
        const matchedDesc = flags.hasDesc && tagPostDetailDesc(tracker);
        if (matchedTitle || matchedDate || matchedDesc) {
          isDetailEnter = true;
          tracker.tag(document.querySelector('.post-meta'), 'vt-meta');
        }
      } else if (fromRoute === 'post' && toRoute === 'blog-list') {
        const link = findLinkByPath('.single-post .title a[href]', fromPath);
        if (link) {
          const row = link.closest('.single-post');
          if (flags.hasTitle) tagBlogListTitle(tracker, link);
          if (row) {
            if (flags.hasDate) tracker.tag(row.querySelector('.date'), 'vt-date');
            if (flags.hasDesc) {
              tagTextOrFallback(
                tracker,
                row.querySelector('.description .vt-desc-text'),
                row.querySelector('.description'),
                'vt-desc'
              );
            }
          }
        }
      } else if (toRoute === 'thought-detail') {
        const matchedTitle = flags.hasTitle && tracker.tag(findDetailHeadingTarget(), 'vt-title');
        if (matchedTitle) {
          isDetailEnter = true;
        }
      } else if (fromRoute === 'thought-detail' && toRoute === 'thought-list') {
        if (flags.hasTitle) {
          tagThoughtListTitle(tracker, fromPath);
        }
      }

      if (isDetailEnter || flags.hasNav) {
        tracker.tag(findTopNavIfSeated(), 'vt-nav');
      }

      return isDetailEnter;
    }

    async function navigateSpa(targetInfo, options) {
      const opts = options || {};
      const token = ++navToken;
      const fromRoute = classifyRoute(currentPath);
      const fromPath = currentPath;
      const toRoute = targetInfo.route;
      const toPath = targetInfo.path;
      const targetUrl = targetInfo.url;
      const hasGiscus = toRoute === 'post' || toRoute === 'thought-detail' || toRoute === 'photo-detail' || toRoute === 'project-detail';

      const rootEl = document.documentElement;
      clearTimeout(activeRevealTimer);
      clearTimeout(activeGiscusTimer);

      if (!opts.isPopstate) {
        saveCurrentScrollState();
        if ('scrollRestoration' in window.history) {
          try { window.history.scrollRestoration = 'manual'; } catch (e) {}
        }
      }

      let html;
      let applyStyles;
      let newDoc;
      try {
        const results = await Promise.all([
          fetchBlogHtml(targetUrl),
          ensureRouteScripts(toRoute)
        ]);
        if (token !== navToken) return;
        html = results[0];
        newDoc = new window.DOMParser().parseFromString(html, 'text/html');
        if (!newDoc || !newDoc.getElementById('main-content')) {
          throw new Error('Missing #main-content');
        }
        applyStyles = await preparePageStylesheets(newDoc);
        if (token !== navToken) return;
      } catch (err) {
        if (token !== navToken) return;
        window.location.href = targetUrl.href;
        return;
      }

      const mainEl = document.getElementById('main-content');
      const newMain = newDoc.getElementById('main-content');
      if (!mainEl || !newMain) {
        window.location.href = targetUrl.href;
        return;
      }

      // 剥离 newMain 内由路由器接管的样式标签（如 code.css）与内联 Giscus 脚本
      newMain.querySelectorAll('link[rel="stylesheet"], script').forEach((node) => node.remove());

      if (activeTransition) {
        try { activeTransition.skipTransition(); } catch (e) {}
        activeTransition = null;
      }
      rootEl.classList.remove('vt-detail-enter', 'vt-detail-reveal');
      clearPhotoVtClasses(rootEl);
      clearDetailRevealMarks();

      if (typeof window.hideLinkPreview === 'function') {
        window.hideLinkPreview();
      }

      const outTracker = makeTagTracker();
      const inTracker = makeTagTracker();
      const skipSharedReturn = Boolean(opts.skipSharedReturn);
      const skipTransition = Boolean(opts.skipTransition) || prefersReducedMotion();
      const flags = skipSharedReturn
        ? { hasTitle: false, hasDate: false, hasDesc: false, hasNav: false }
        : tagOutgoingElements(outTracker, fromRoute, toRoute, toPath, opts, targetUrl);
      const photoTurnMode = !skipTransition ? resolvePhotoTurnMode(fromRoute, toRoute, opts) : '';
      const wantsTurnReveal = Boolean(photoTurnMode && (toRoute === 'photo-detail' || toRoute === 'project-detail'));

      let isDetailEnter = false;

      const performSwap = () => {
        outTracker.cleanup();
        teardownCurrentPage();
        applyStyles();

        // 同步博客照片明信片（#image-container）
        const curBlogPostcard = document.getElementById('image-container');
        const newBlogPostcard = newDoc.getElementById('image-container');
        if (!newBlogPostcard && curBlogPostcard) {
          if (typeof window.suspendHomePostcard === 'function') {
            window.suspendHomePostcard();
          }
          parkedBlogPostcardEl = curBlogPostcard;
          curBlogPostcard.remove();
        } else if (newBlogPostcard && !curBlogPostcard && mainEl.parentNode) {
          if (parkedBlogPostcardEl) {
            mainEl.parentNode.insertBefore(parkedBlogPostcardEl, mainEl);
            parkedBlogPostcardEl = null;
            if (typeof window.resumeHomePostcard === 'function') {
              window.resumeHomePostcard();
            }
          } else {
            mainEl.parentNode.insertBefore(document.importNode(newBlogPostcard, true), mainEl);
            if (typeof window.initHomePostcard === 'function') {
              window.initHomePostcard();
            }
          }
        }

        // 同步想法文字明信片（#thought-postcard-card）
        const curThoughtPostcard = document.getElementById('thought-postcard-card');
        const newThoughtPostcard = newDoc.getElementById('thought-postcard-card');
        if (!newThoughtPostcard && curThoughtPostcard) {
          if (typeof window.suspendThoughtPostcard === 'function') {
            window.suspendThoughtPostcard();
          }
          parkedThoughtPostcardEl = curThoughtPostcard;
          curThoughtPostcard.remove();
        } else if (newThoughtPostcard && !curThoughtPostcard && mainEl.parentNode) {
          if (parkedThoughtPostcardEl) {
            mainEl.parentNode.insertBefore(parkedThoughtPostcardEl, mainEl);
            parkedThoughtPostcardEl = null;
            if (typeof window.resumeThoughtPostcard === 'function') {
              window.resumeThoughtPostcard();
            }
          } else {
            mainEl.parentNode.insertBefore(document.importNode(newThoughtPostcard, true), mainEl);
            if (typeof window.initThoughtPostcard === 'function') {
              window.initThoughtPostcard();
            }
          }
        }

        mainEl.className = newMain.className;
        const frag = document.createDocumentFragment();
        for (let child = newMain.firstChild; child; child = child.nextSibling) {
          frag.appendChild(document.importNode(child, true));
        }
        mainEl.replaceChildren(frag);
        syncHeadMetadata(newDoc);

        const nextUrlStr = targetUrl.pathname + targetUrl.search + targetUrl.hash;
        if (!opts.isPopstate) {
          window.history.pushState({ vtBlogSpa: true, scrollY: 0 }, '', nextUrlStr);
        }

        currentHref = window.location.href;
        currentPath = normalizePath(currentHref);
        currentPageKey = window.location.pathname + window.location.search;

        if (typeof window.reinitSpaPage === 'function') {
          window.reinitSpaPage(toRoute);
        } else if (typeof window.reinitBlogPage === 'function') {
          window.reinitBlogPage(toRoute);
        }

        if (opts.isPopstate) {
          const y = typeof opts.restoreScrollY === 'number' ? opts.restoreScrollY : 0;
          window.scrollTo(0, y);
        } else if (targetUrl.hash && targetUrl.hash.length > 1) {
          let hashId = targetUrl.hash.slice(1);
          try { hashId = decodeURIComponent(hashId); } catch (e) {}
          const hashEl = document.getElementById(hashId);
          if (hashEl) {
            if (toRoute !== 'blog-list' && typeof window.lockHashAnchorScroll === 'function') {
              window.lockHashAnchorScroll();
            } else {
              hashEl.scrollIntoView({ behavior: 'auto' });
            }
          } else {
            window.scrollTo(0, 0);
          }
        } else {
          window.scrollTo(0, 0);
        }

        if (typeof window.syncBackToTop === 'function') {
          window.syncBackToTop();
        }
        if (opts.isPopstate && toRoute === 'blog-list') {
          window.dispatchEvent(new Event('scroll'));
        }

        if (photoTurnMode) {
          isDetailEnter = false;
          const creaseEl = mountPhotoPageCrease();
          applyRandomPageTurnGeometry(rootEl, creaseEl);
          if (wantsTurnReveal) {
            const creaseH = creaseEl ? creaseEl.getBoundingClientRect().height : 0;
            activeTurnBlocksCleanup = tagTurnRevealBlocks(toRoute, creaseH);
          }
          rootEl.classList.add(photoTurnMode === 'turn-back' ? 'vt-photo-turn-back' : 'vt-photo-turn-forward');
        } else if (skipSharedReturn) {
          isDetailEnter = false;
        } else {
          isDetailEnter = tagIncomingElements(inTracker, fromRoute, toRoute, fromPath, flags);
          if (isDetailEnter && !skipTransition) {
            prepareDetailEnter(rootEl);
          }
        }
      };

      if (skipTransition) {
        performSwap();
        inTracker.cleanup();
        if (hasGiscus) mountGiscusInPage();
        trackVirtualPageView();
        return;
      }

      const vt = document.startViewTransition(performSwap);
      activeTransition = vt;

      if (photoTurnMode) {
        vt.ready.then(() => {
          if (activePageCreaseEl && activeTransition === vt) {
            activePageCreaseEl.classList.add(
              photoTurnMode === 'turn-back' ? 'is-live-retiring-back' : 'is-live-retiring-forward'
            );
          }
        }).catch(() => {});
      }

      let revealed = false;
      const finishReveal = () => {
        if (revealed) return;
        revealed = true;
        clearTimeout(failsafeTimer);
        if (activeTransition === vt) activeTransition = null;
        outTracker.cleanup();
        inTracker.cleanup();
        clearPhotoVtClasses(rootEl);
        if (token !== navToken) return;

        if (isDetailEnter) {
          activeRevealTimer = startPostReveal(rootEl);
        } else {
          rootEl.classList.remove('vt-detail-enter');
          clearDetailRevealMarks();
        }

        if (hasGiscus) {
          activeGiscusTimer = setTimeout(mountGiscusInPage, isDetailEnter ? 380 : 80);
        }
        trackVirtualPageView();
      };

      const failsafeTimer = setTimeout(finishReveal, photoTurnMode ? 820 : 650);
      vt.finished.finally(finishReveal);
    }

    function warmLink(anchor) {
      if (!anchor || anchor.hasAttribute('download') || anchor.hasAttribute('data-no-prefetch')) return;
      if (anchor.target && anchor.target !== '_self') return;
      const currentSection = getSpaSection(classifyRoute(currentPath));
      if (!currentSection) return;
      const target = parseEligibleSpaUrl(anchor.href, currentSection);
      if (!target) return;
      if (target.url.pathname === window.location.pathname && target.url.search === window.location.search) return;
      preloadForRoute(target.route);
      fetchBlogHtml(target.url).catch(() => {});
    }

    // 悬停 60ms / 触摸 / 聚焦即在后台预取目标页 HTML + CSS + 脚本到内存
    document.addEventListener('pointerover', (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      const anchor = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!anchor) return;
      const href = anchor.href;
      if (!href || href === pendingHoverHref) return;
      clearTimeout(hoverTimer);
      pendingHoverHref = href;
      hoverTimer = setTimeout(() => {
        hoverTimer = null;
        pendingHoverHref = '';
        if (anchor.isConnected) warmLink(anchor);
      }, HOVER_PREFETCH_MS);
    }, { passive: true });

    document.addEventListener('pointerout', (e) => {
      if (!hoverTimer) return;
      const anchor = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!anchor) return;
      if (e.relatedTarget && anchor.contains(e.relatedTarget)) return;
      clearTimeout(hoverTimer);
      hoverTimer = null;
      pendingHoverHref = '';
    }, { passive: true });

    document.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const anchor = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (anchor) warmLink(anchor);
    }, { passive: true });

    document.addEventListener('touchstart', (e) => {
      const anchor = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (anchor) warmLink(anchor);
    }, { passive: true });

    document.addEventListener('focusin', (e) => {
      const anchor = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (anchor) warmLink(anchor);
    }, { passive: true });

    // 拦截日志 / 想法同分区内的列表 ↔ 详情 / 上下篇点击，走同文档 startViewTransition
    document.addEventListener('click', (e) => {
      if (e.defaultPrevented) return;
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!anchor || anchor.hasAttribute('download')) return;
      if (anchor.target && anchor.target !== '_self') return;

      const currentSection = getSpaSection(classifyRoute(currentPath));
      if (!currentSection) return;

      const target = parseEligibleSpaUrl(anchor.href, currentSection);
      if (!target) return;

      // 同页仅 hash 变化交给原生锚点/分类逻辑处理
      if (target.url.pathname === window.location.pathname && target.url.search === window.location.search) {
        return;
      }

      e.preventDefault();
      lastClickedEl = anchor;
      lastClickTime = Date.now();
      navigateSpa(target, { isPopstate: false, clickedEl: anchor });
    });

    // 持续记录当前页滚动位置，供后退瞬时精准落位
    window.addEventListener('scroll', () => {
      currentPageKey = window.location.pathname + window.location.search;
      scrollByKey.set(currentPageKey, window.scrollY);
    }, { passive: true });

    // 后退 / 前进同文档无缝切换，精准恢复列表滚动位置并反向飞回标题
    window.addEventListener('popstate', (e) => {
      const nextKey = window.location.pathname + window.location.search;
      if (nextKey === currentPageKey) return;

      const fromSection = getSpaSection(classifyRoute(currentPath));
      const target = parseEligibleSpaUrl(window.location.href, fromSection);
      if (!fromSection || !target) {
        window.location.reload();
        return;
      }

      const restoreY = (e.state && typeof e.state.scrollY === 'number')
        ? e.state.scrollY
        : (scrollByKey.get(nextKey) || 0);

      // 触屏手势返回或浏览器已执行原生滑屏过渡（hasUAVisualTransition）时，去掉标题飞回列表原位的反向动画
      const hasUaTransition = Boolean(e && e.hasUAVisualTransition);
      const edgeSwipe = isRecentEdgeSwipe();
      const touchDevice = isCoarseTouchDevice();
      const supportsUaFlag = Boolean(e && 'hasUAVisualTransition' in e);
      const skipTransition = hasUaTransition || edgeSwipe || (touchDevice && !supportsUaFlag);
      const skipSharedReturn = skipTransition || touchDevice;
      lastTouchBackGestureTs = 0;

      navigateSpa(target, {
        isPopstate: true,
        restoreScrollY: restoreY,
        skipTransition,
        skipSharedReturn
      });
    });

    window.addEventListener('pagehide', () => {
      clearTimeout(activeRevealTimer);
      clearTimeout(activeGiscusTimer);
      document.documentElement.classList.remove('vt-detail-enter', 'vt-detail-reveal');
      clearPhotoVtClasses(document.documentElement);
      clearDetailRevealMarks();
      if ('scrollRestoration' in window.history) {
        try { window.history.scrollRestoration = 'auto'; } catch (e) {}
      }
    });

    // 初始化登记当前已加载脚本/样式并空闲预热对向资源
    const boot = () => {
      recordInitialScripts();
      document.head.querySelectorAll('link[rel="stylesheet"]').forEach((l) => {
        if (l.sheet) l.dataset.vtCssLoaded = '1';
      });
      const route = classifyRoute(currentPath);
      if (!getSpaSection(route)) return;

      try {
        const prevState = (window.history.state && typeof window.history.state === 'object')
          ? window.history.state
          : {};
        window.history.replaceState(
          Object.assign({}, prevState, { vtBlogSpa: true, scrollY: window.scrollY }),
          ''
        );
      } catch (e) {}

      const warmOpposite = () => {
        const q = getAssetQuery();
        if (route === 'blog-list') {
          ensurePageCss('/assets/css/post.css' + q).catch(() => {});
        } else if (route === 'post') {
          preloadForRoute('blog-list');
          const blogUrl = parseEligibleSpaUrl('/blog/', 'blog');
          if (blogUrl) fetchBlogHtml(blogUrl.url).catch(() => {});
        } else if (route === 'thought-list') {
          ensurePageCss('/assets/css/thought.css' + q).catch(() => {});
        } else if (route === 'thought-detail') {
          preloadForRoute('thought-list');
          const thoughtUrl = parseEligibleSpaUrl('/thought/', 'thought');
          if (thoughtUrl) fetchBlogHtml(thoughtUrl.url).catch(() => {});
        } else if (route === 'photo-list') {
          preloadForRoute('photo-detail');
        } else if (route === 'photo-detail') {
          preloadForRoute('photo-list');
          const photoUrl = parseEligibleSpaUrl('/photo/', 'photo');
          if (photoUrl) fetchBlogHtml(photoUrl.url).catch(() => {});
        } else if (route === 'project-list') {
          preloadForRoute('project-detail');
        } else if (route === 'project-detail') {
          preloadForRoute('project-list');
          const projectUrl = parseEligibleSpaUrl('/project/', 'project');
          if (projectUrl) fetchBlogHtml(projectUrl.url).catch(() => {});
        }
      };

      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(warmOpposite, { timeout: 1200 });
      } else {
        setTimeout(warmOpposite, 350);
      }
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', boot, { once: true });
    } else {
      boot();
    }
  })();
})();
