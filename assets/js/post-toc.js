(function() {
  'use strict';

  const MIN_HEADINGS = 3;
  const SCROLL_OFFSET = 104;

  const LIST_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>';
  const CHEVRON_SVG = '<svg class="post-toc-chevron" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M6 9l6 6 6-6"/></svg>';
  const CLOSE_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M18 6L6 18M6 6l12 12"/></svg>';

  let activeCleanup = null;

  function destroyPostToc() {
    if (typeof activeCleanup === 'function') {
      const fn = activeCleanup;
      activeCleanup = null;
      fn();
    }
  }

  function ensureHeadingIds(headings) {
    const usedIds = new Set();
    document.querySelectorAll('[id]').forEach((el) => {
      if (el.id) usedIds.add(el.id);
    });

    const seenHeadingIds = new Set();
    headings.forEach((heading, idx) => {
      let id = (heading.getAttribute('id') || '').trim();
      if (!id || seenHeadingIds.has(id)) {
        const base = id || `section-${idx + 1}`;
        let candidate = base;
        let suffix = 2;
        while (usedIds.has(candidate) || seenHeadingIds.has(candidate)) {
          candidate = `${base}-${suffix++}`;
        }
        id = candidate;
        heading.id = id;
      }
      usedIds.add(id);
      seenHeadingIds.add(id);
    });
  }

  function buildTocList(items, onJump) {
    const ul = document.createElement('ul');
    ul.className = 'post-toc-list';
    const links = [];

    items.forEach((item, index) => {
      const li = document.createElement('li');
      li.className = `post-toc-item post-toc-depth-${item.depth}`;

      const a = document.createElement('a');
      a.className = 'post-toc-link';
      a.href = `#${encodeURIComponent(item.id)}`;
      a.textContent = item.text;
      a.dataset.tocIndex = String(index);

      a.addEventListener('click', (e) => {
        e.preventDefault();
        onJump(index);
      });

      li.appendChild(a);
      ul.appendChild(li);
      links.push(a);
    });

    return { ul, links };
  }

  function getCleanHeadingText(heading) {
    if (!heading) return '';
    if (!heading.querySelector('.heading-anchor')) {
      return (heading.textContent || '').trim();
    }
    const clone = heading.cloneNode(true);
    clone.querySelectorAll('.heading-anchor').forEach((node) => node.remove());
    return (clone.textContent || '').trim();
  }

  function initPostToc() {
    destroyPostToc();
    const layoutEl = document.querySelector('.post-layout');
    if (!layoutEl || layoutEl.dataset.toc === 'false') return;

    const postEl = layoutEl.querySelector('.post');
    if (!postEl) return;

    const rawHeadings = Array.from(postEl.querySelectorAll('h2, h3')).filter(
      (h) => getCleanHeadingText(h).length > 0
    );

    if (rawHeadings.length < MIN_HEADINGS) return;

    ensureHeadingIds(rawHeadings);

    const levels = rawHeadings.map((h) => parseInt(h.tagName.slice(1), 10));
    const minLevel = Math.min(...levels);

    const items = rawHeadings.map((h, i) => ({
      el: h,
      id: h.id,
      text: getCleanHeadingText(h),
      depth: Math.min(1, levels[i] - minLevel)
    }));

    let activeIndex = -1;
    let rafId = 0;
    let lockUntil = 0;
    const linkGroups = [];
    let railStickyEl = null;
    let dialogEl = null;
    let dialogBodyEl = null;
    let fabTrigger = null;

    function syncActiveLink(index) {
      if (index === activeIndex) return;
      activeIndex = index;

      linkGroups.forEach((links) => {
        links.forEach((link, i) => {
          const isCurrent = i === index;
          link.classList.toggle('is-active', isCurrent);
          if (isCurrent) {
            link.setAttribute('aria-current', 'location');
          } else {
            link.removeAttribute('aria-current');
          }
        });
      });

      // 仅在侧边目录容器内局部滚动，避免干扰主窗口滚动
      if (railStickyEl && index >= 0 && linkGroups[0] && linkGroups[0][index]) {
        const activeLink = linkGroups[0][index];
        const navRect = railStickyEl.getBoundingClientRect();
        if (navRect.height > 0) {
          const linkRect = activeLink.getBoundingClientRect();
          if (linkRect.top < navRect.top + 40 || linkRect.bottom > navRect.bottom - 24) {
            const targetTop = activeLink.offsetTop - railStickyEl.clientHeight / 2 + activeLink.offsetHeight / 2;
            railStickyEl.scrollTo({
              top: Math.max(0, targetTop),
              behavior: prefersReducedMotion() ? 'auto' : 'smooth'
            });
          }
        }
      }
    }

    function jumpTo(index, closeDialog) {
      const item = items[index];
      if (!item) return;

      if (closeDialog && dialogEl && dialogEl.open) {
        dialogEl.close();
      }

      lockUntil = Date.now() + 650;
      syncActiveLink(index);

      const behavior = prefersReducedMotion() ? 'auto' : 'smooth';
      item.el.scrollIntoView({ behavior, block: 'start' });

      try {
        history.replaceState(history.state, '', `#${encodeURIComponent(item.id)}`);
      } catch (e) {
        // ignore history errors on file://
      }
    }

    // 1. 宽屏右侧悬浮目录轨道
    const railAside = document.createElement('aside');
    railAside.className = 'post-toc-rail';
    railAside.setAttribute('aria-label', '文章目录');

    railStickyEl = document.createElement('nav');
    railStickyEl.className = 'post-toc-sticky';

    const railTitle = document.createElement('div');
    railTitle.className = 'post-toc-title';
    railTitle.textContent = '目录';

    const railList = buildTocList(items, (idx) => jumpTo(idx, false));
    linkGroups.push(railList.links);

    railStickyEl.appendChild(railTitle);
    railStickyEl.appendChild(railList.ul);
    railAside.appendChild(railStickyEl);
    layoutEl.appendChild(railAside);

    // 2. 窄屏 / 移动端文首可折叠目录
    const inlineDetails = document.createElement('details');
    inlineDetails.className = 'post-toc-inline';

    const inlineSummary = document.createElement('summary');
    inlineSummary.className = 'post-toc-summary';
    inlineSummary.innerHTML =
      '<span class="post-toc-summary-left">' + LIST_SVG +
      `<span>目录</span><span class="post-toc-count">${items.length} 节</span></span>` +
      CHEVRON_SVG;

    const inlineBody = document.createElement('div');
    inlineBody.className = 'post-toc-inline-body';
    const inlineList = buildTocList(items, (idx) => {
      inlineDetails.open = false;
      jumpTo(idx, false);
    });
    linkGroups.push(inlineList.links);

    inlineBody.appendChild(inlineList.ul);
    inlineDetails.appendChild(inlineSummary);
    inlineDetails.appendChild(inlineBody);
    layoutEl.insertBefore(inlineDetails, layoutEl.firstChild);

    // 3. 窄屏 / 移动端中途阅读时的轻量浮动目录按钮 + 原生 <dialog> 抽屉
    fabTrigger = document.createElement('button');
    fabTrigger.type = 'button';
    fabTrigger.className = 'post-toc-fab';
    fabTrigger.setAttribute('aria-label', '打开文章目录');
    fabTrigger.setAttribute('aria-haspopup', 'dialog');
    fabTrigger.innerHTML = LIST_SVG + '<span>目录</span>';

    dialogEl = document.createElement('dialog');
    dialogEl.className = 'post-toc-dialog';
    dialogEl.setAttribute('aria-label', '文章目录');
    dialogEl.setAttribute('closedby', 'any');

    const dialogHeader = document.createElement('div');
    dialogHeader.className = 'post-toc-dialog-header';
    dialogHeader.innerHTML = `<span class="post-toc-dialog-title">目录<span class="post-toc-count">${items.length} 节</span></span>`;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'post-toc-dialog-close';
    closeBtn.setAttribute('aria-label', '关闭目录');
    closeBtn.innerHTML = CLOSE_SVG;
    closeBtn.addEventListener('click', () => dialogEl.close());
    dialogHeader.appendChild(closeBtn);

    dialogBodyEl = document.createElement('div');
    dialogBodyEl.className = 'post-toc-dialog-body';
    const dialogList = buildTocList(items, (idx) => jumpTo(idx, true));
    linkGroups.push(dialogList.links);
    dialogBodyEl.appendChild(dialogList.ul);

    dialogEl.appendChild(dialogHeader);
    dialogEl.appendChild(dialogBodyEl);

    dialogEl.addEventListener('click', (e) => {
      if (e.target === dialogEl) {
        dialogEl.close();
      }
    });

    fabTrigger.addEventListener('click', () => {
      if (typeof dialogEl.showModal === 'function') {
        dialogEl.showModal();
      } else {
        dialogEl.setAttribute('open', '');
      }
      if (activeIndex >= 0 && dialogList.links[activeIndex]) {
        const activeLink = dialogList.links[activeIndex];
        const targetTop = activeLink.offsetTop - dialogBodyEl.clientHeight / 2 + activeLink.offsetHeight / 2;
        dialogBodyEl.scrollTop = Math.max(0, targetTop);
      }
    });

    document.body.appendChild(fabTrigger);
    document.body.appendChild(dialogEl);

    // 滚动监听：高亮当前章节 + 控制窄屏浮动按钮显隐
    function computeActiveHeading() {
      rafId = 0;

      // 窄屏浮动按钮：仅在滚过文首目录且正文尚未结束时显示
      const inlineRect = inlineDetails.getBoundingClientRect();
      const postRect = postEl.getBoundingClientRect();
      const showFab = inlineRect.bottom < 0 && postRect.bottom > 120;
      fabTrigger.classList.toggle('is-visible', showFab);

      if (Date.now() < lockUntil) return;

      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 24;
      if (atBottom) {
        syncActiveLink(items.length - 1);
        return;
      }

      let current = -1;
      for (let i = 0; i < items.length; i++) {
        if (items[i].el.getBoundingClientRect().top <= SCROLL_OFFSET) {
          current = i;
        } else {
          break;
        }
      }
      syncActiveLink(current >= 0 ? current : 0);
    }

    function scheduleScrollUpdate() {
      if (!rafId) {
        rafId = requestAnimationFrame(computeActiveHeading);
      }
    }

    window.addEventListener('scroll', scheduleScrollUpdate, { passive: true });
    window.addEventListener('resize', scheduleScrollUpdate, { passive: true });

    activeCleanup = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      window.removeEventListener('scroll', scheduleScrollUpdate);
      window.removeEventListener('resize', scheduleScrollUpdate);
      if (dialogEl) {
        try { if (dialogEl.open) dialogEl.close(); } catch (e) {}
        dialogEl.remove();
      }
      if (fabTrigger) fabTrigger.remove();
      if (railAside) railAside.remove();
      if (inlineDetails) inlineDetails.remove();
    };

    // 初始化高亮状态
    computeActiveHeading();
  }

  window.initPostToc = initPostToc;
  window.destroyPostToc = destroyPostToc;
})();
