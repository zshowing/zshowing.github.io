(function() {
  'use strict';

  const HANDOFF_KEY = 'jon_vt_handoff';
  const HANDOFF_MAX_AGE = 2500;
  let lastClickedEl = null;
  let lastClickTime = 0;

  function prefersReducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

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

  function findPhotoGridByPath(targetPath) {
    const clicked = getFreshClickedAnchor(targetPath);
    if (clicked) {
      const grid = clicked.closest('.photo-grid');
      if (grid) return grid;
    }
    const links = document.querySelectorAll('.photo-grid a[href]');
    for (let i = 0; i < links.length; i++) {
      if (normalizePath(links[i].href) === targetPath) {
        return links[i].closest('.photo-grid');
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

  function findPostDescTarget() {
    return document.querySelector('.post-meta .post-desc .vt-desc-text') || document.querySelector('.post-meta .post-desc');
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

  // 优先紧贴文本 span；若为多行折断 inline span（如带引号伪元素的长相册简介），自动回退到容器块盒
  function tagTextOrFallback(tracker, primaryEl, fallbackEl, name) {
    if (tracker.tag(primaryEl, name)) return true;
    if (fallbackEl && fallbackEl !== primaryEl) {
      return tracker.tag(fallbackEl, name);
    }
    return false;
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
            hasTitle = tracker.tag(link, 'vt-title');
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
        hasDesc = tracker.tag(findPostDescTarget(), 'vt-desc');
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
    // 4. 摄影集列表 -> 摄影集详情（封面图 + 标题 + 日期 + 简介）
    else if (fromRoute === 'photo-list' && toRoute === 'photo-detail') {
      const grid = findPhotoGridByPath(toPath);
      if (grid) {
        hasCover = tracker.tag(grid.querySelector('img'), 'vt-photo-cover');
        hasTitle = tracker.tag(grid.querySelector('.photo-title a'), 'vt-title');
        hasDate = tracker.tag(
          grid.querySelector('.photo-date .vt-date-text') || grid.querySelector('.photo-date'),
          'vt-date'
        );
        hasDesc = tagTextOrFallback(
          tracker,
          grid.querySelector('.photo-description .vt-desc-text'),
          grid.querySelector('.photo-description'),
          'vt-desc'
        );
      }
    }
    // 5. 摄影集详情 -> 摄影集列表（含 Safari 18.x 浏览器后退）
    else if (fromRoute === 'photo-detail' && (toRoute === 'photo-list' || toRoute === 'unknown')) {
      hasCover = tracker.tag(findFirstPhotoTarget(), 'vt-photo-cover');
      hasTitle = tracker.tag(findDetailHeadingTarget(), 'vt-title');
      hasDate = tracker.tag(
        document.querySelector('.photolist-wrapper .photo-date .vt-date-text') ||
        document.querySelector('.photolist-wrapper .photo-date'),
        'vt-date'
      );
      hasDesc = tagTextOrFallback(
        tracker,
        document.querySelector('.photolist-wrapper .photo-description .vt-desc-text'),
        document.querySelector('.photolist-wrapper .photo-description'),
        'vt-desc'
      );
    }
    // 6. 项目列表 -> 项目详情（标题 + 重点项目日期）
    else if (fromRoute === 'project-list' && toRoute === 'project-detail') {
      const card = findProjectCardByPath(toPath);
      if (card) {
        hasTitle = tracker.tag(getProjectTitleFromCard(card), 'vt-title');
        hasDate = tracker.tag(card.querySelector('.project-date .vt-date-text'), 'vt-date');
      }
    }
    // 7. 项目详情 -> 项目列表（含 Safari 18.x 浏览器后退）
    else if (fromRoute === 'project-detail' && (toRoute === 'project-list' || toRoute === 'unknown')) {
      hasTitle = tracker.tag(findDetailHeadingTarget(), 'vt-title');
      hasDate = tracker.tag(document.querySelector('.project-detail-date .vt-date-text'), 'vt-date');
    }
    // 8. 日常想法列表 -> 日常想法详情
    else if (fromRoute === 'thought-list' && toRoute === 'thought-detail') {
      hasTitle = tracker.tag(findThoughtTitleByPath(toPath), 'vt-title');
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
      writeHandoff({
        from: fromPath,
        to: toPath || '*',
        hasTitle,
        hasDate,
        hasDesc,
        hasCover,
        hasTag,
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

    // 列表 / 标签 / 首页 / 上一篇 -> 日志详情
    if (toRoute === 'post' && (fromRoute === 'blog-list' || fromRoute === 'tag-list' || fromRoute === 'home' || fromRoute === 'post')) {
      if (fromRoute === 'tag-list' && handoff.hasTag) {
        tracker.tag(findTagLinkTextByPath('.post-tags a[href]', fromPath), 'vt-tag');
      } else {
        if (handoff.hasTitle) tracker.tag(findPostTitleTarget(), 'vt-title');
        if (handoff.hasDate) tracker.tag(findPostDateTarget(), 'vt-date');
        if (handoff.hasDesc) tracker.tag(findPostDescTarget(), 'vt-desc');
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
        if (handoff.hasTitle) tracker.tag(link, 'vt-title');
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
    // 摄影集列表 -> 摄影集详情
    else if (fromRoute === 'photo-list' && toRoute === 'photo-detail') {
      if (handoff.hasCover) tracker.tag(findFirstPhotoTarget(), 'vt-photo-cover');
      if (handoff.hasTitle) tracker.tag(findDetailHeadingTarget(), 'vt-title');
      if (handoff.hasDate) {
        tracker.tag(
          document.querySelector('.photolist-wrapper .photo-date .vt-date-text') ||
          document.querySelector('.photolist-wrapper .photo-date'),
          'vt-date'
        );
      }
      if (handoff.hasDesc) {
        tagTextOrFallback(
          tracker,
          document.querySelector('.photolist-wrapper .photo-description .vt-desc-text'),
          document.querySelector('.photolist-wrapper .photo-description'),
          'vt-desc'
        );
      }
    }
    // 摄影集详情 -> 摄影集列表
    else if (fromRoute === 'photo-detail' && toRoute === 'photo-list') {
      const grid = findPhotoGridByPath(fromPath);
      if (grid) {
        if (handoff.hasCover) tracker.tag(grid.querySelector('img'), 'vt-photo-cover');
        if (handoff.hasTitle) tracker.tag(grid.querySelector('.photo-title a'), 'vt-title');
        if (handoff.hasDate) {
          tracker.tag(
            grid.querySelector('.photo-date .vt-date-text') || grid.querySelector('.photo-date'),
            'vt-date'
          );
        }
        if (handoff.hasDesc) {
          tagTextOrFallback(
            tracker,
            grid.querySelector('.photo-description .vt-desc-text'),
            grid.querySelector('.photo-description'),
            'vt-desc'
          );
        }
      }
    }
    // 项目列表 -> 项目详情
    else if (fromRoute === 'project-list' && toRoute === 'project-detail') {
      if (handoff.hasTitle) tracker.tag(findDetailHeadingTarget(), 'vt-title');
      if (handoff.hasDate) tracker.tag(document.querySelector('.project-detail-date .vt-date-text'), 'vt-date');
    }
    // 项目详情 -> 项目列表
    else if (fromRoute === 'project-detail' && toRoute === 'project-list') {
      const card = findProjectCardByPath(fromPath);
      if (card) {
        if (handoff.hasTitle) tracker.tag(getProjectTitleFromCard(card), 'vt-title');
        if (handoff.hasDate) tracker.tag(card.querySelector('.project-date .vt-date-text'), 'vt-date');
      }
    }
    // 日常想法列表 / 上下篇 -> 日常想法详情
    else if ((fromRoute === 'thought-list' || fromRoute === 'thought-detail') && toRoute === 'thought-detail' && handoff.hasTitle) {
      tracker.tag(findDetailHeadingTarget(), 'vt-title');
    }
    // 日常想法详情 -> 日常想法列表
    else if (fromRoute === 'thought-detail' && toRoute === 'thought-list' && handoff.hasTitle) {
      tracker.tag(findThoughtTitleByPath(fromPath), 'vt-title');
    }

    e.viewTransition.finished.finally(tracker.cleanup);
  });
})();
