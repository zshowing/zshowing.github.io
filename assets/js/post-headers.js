(function() {
  'use strict';

  // 求解单峰连续三次贝塞尔进度 p(t)，保证起飞柔和加速、中段无顿挫、落地丝滑减速
  function makeCubicBezier(x1, y1, x2, y2) {
    const cx = 3 * x1;
    const bx = 3 * (x2 - x1) - cx;
    const ax = 1 - cx - bx;
    const cy = 3 * y1;
    const by = 3 * (y2 - y1) - cy;
    const ay = 1 - cy - by;

    function sampleX(u) { return ((ax * u + bx) * u + cx) * u; }
    function sampleY(u) { return ((ay * u + by) * u + cy) * u; }
    function sampleDerivX(u) { return (3 * ax * u + 2 * bx) * u + cx; }

    return function(t) {
      if (t <= 0) return 0;
      if (t >= 1) return 1;
      let u = t;
      for (let i = 0; i < 6; i++) {
        const err = sampleX(u) - t;
        const d = sampleDerivX(u);
        if (Math.abs(err) < 1e-5 || Math.abs(d) < 1e-6) break;
        u -= err / d;
      }
      u = Math.max(0, Math.min(1, u));
      return sampleY(u);
    };
  }

  const flightEase = makeCubicBezier(0.36, 0.0, 0.26, 1.0);
  const FLIGHT_STEPS = 24;
  let sharedPostsCache = null;
  let sharedFetchPromise = null;
  let activeCleanup = null;

  function destroyPostHeaders() {
    if (typeof activeCleanup === 'function') {
      const fn = activeCleanup;
      activeCleanup = null;
      fn();
    }
  }

  function registerPostHeaders() {
    destroyPostHeaders();
    const dateBtn = document.getElementById('sort-btn-date');
    const categoryBtn = document.getElementById('sort-btn-category');
    const sortBar = document.querySelector('.post-sort');
    const allPosts = document.getElementById('all-posts');
    const indexTrigger = document.getElementById('blog-index-trigger');
    const indexLabelEl = indexTrigger ? (indexTrigger.querySelector('.post-index-text') || indexTrigger.querySelector('.post-index-label')) : null;
    const indexSubEl = indexTrigger ? indexTrigger.querySelector('.post-index-sub') : null;
    const jumpPopover = document.getElementById('blog-index-popover');
    const jumpHeading = document.getElementById('blog-jump-heading');
    const jumpMeta = document.getElementById('blog-jump-meta');
    const jumpList = document.getElementById('blog-jump-list');
    const jumpTopBtn = document.getElementById('blog-jump-top');

    if (!dateBtn || !categoryBtn || !allPosts) return;

    const defaultLabel = (indexTrigger && indexTrigger.dataset.defaultLabel) || '目录';
    const yearSpan = (indexTrigger && indexTrigger.dataset.yearSpan) || '';
    const baseUrl = allPosts.dataset.baseurl || '';
    const HYSTERESIS_RATIO = 1.08;
    const supportsNativePopover = Boolean(
      jumpPopover
      && typeof jumpPopover.showPopover === 'function'
      && Object.hasOwn(HTMLElement.prototype, 'popover')
    );
    const supportsAnchorPos = Boolean(
      window.CSS
      && typeof window.CSS.supports === 'function'
      && window.CSS.supports('position-area', 'block-end')
    );

    let currentView = 'date';
    let switchToken = 0;
    let activeAnimations = [];
    let sections = [];
    let activeSectionIndex = -1;
    let activeLabelAnim = null;
    let scrollRafId = 0;
    let anchorLock = null;
    let stickyObserver = null;

    function isJumpOpen() {
      if (!jumpPopover) return false;
      if (supportsNativePopover) {
        try {
          return jumpPopover.matches(':popover-open');
        } catch (e) {
          return false;
        }
      }
      return jumpPopover.classList.contains('is-fallback-open');
    }

    function positionJumpPopover() {
      if (!jumpPopover || !indexTrigger || supportsAnchorPos || !isJumpOpen()) return;
      const rect = indexTrigger.getBoundingClientRect();
      const vw = window.innerWidth || document.documentElement.clientWidth || 390;
      const vh = window.innerHeight || document.documentElement.clientHeight || 800;
      const popW = jumpPopover.offsetWidth || Math.min(332, vw - 24);
      const popH = jumpPopover.offsetHeight || 240;
      const margin = 12;
      const gap = 15;

      let left = rect.left + rect.width / 2 - popW / 2;
      if (left + popW > vw - margin) {
        left = vw - popW - margin;
      }
      left = Math.max(margin, left);

      let top = rect.bottom + gap;
      if (top + popH > vh - margin && rect.top - popH - gap >= margin) {
        top = rect.top - popH - gap;
      } else {
        top = Math.max(margin, Math.min(top, vh - Math.min(popH, vh - margin * 2) - margin));
      }

      jumpPopover.style.inset = 'auto';
      jumpPopover.style.margin = '0';
      jumpPopover.style.left = `${Math.round(left)}px`;
      jumpPopover.style.top = `${Math.round(top)}px`;
    }

    function closeJumpPopover() {
      if (!jumpPopover || !isJumpOpen()) return;
      if (supportsNativePopover) {
        try {
          jumpPopover.hidePopover();
        } catch (e) {
          // ignore
        }
      } else {
        jumpPopover.classList.remove('is-fallback-open');
        if (indexTrigger) indexTrigger.setAttribute('aria-expanded', 'false');
      }
    }

    function syncJumpActiveItem(activeId) {
      if (!jumpList) return;
      const items = jumpList.querySelectorAll('.post-jump-item');
      items.forEach((btn) => {
        const match = Boolean(activeId) && btn.dataset.targetId === activeId;
        btn.classList.toggle('is-current', match);
        if (match) {
          btn.setAttribute('aria-current', 'true');
        } else {
          btn.removeAttribute('aria-current');
        }
      });
    }

    function renderJumpMenu() {
      if (!jumpList) return;
      const isCategory = currentView === 'category';
      if (jumpHeading) {
        jumpHeading.textContent = isCategory ? '分类目录' : '编年目录';
      }
      if (jumpMeta) {
        jumpMeta.textContent = isCategory
          ? `${sections.length} 个分类`
          : `${defaultLabel} · ${sections.length} 年`;
      }
      jumpList.dataset.mode = currentView;

      const frag = document.createDocumentFragment();
      sections.forEach((sec) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'post-jump-item';
        btn.dataset.targetId = sec.id;

        const nameSpan = document.createElement('span');
        nameSpan.className = 'post-jump-name';
        nameSpan.textContent = sec.label;

        const countSpan = document.createElement('span');
        countSpan.className = 'post-jump-count';
        countSpan.textContent = String(sec.count);

        btn.appendChild(nameSpan);
        btn.appendChild(countSpan);
        frag.appendChild(btn);
      });

      jumpList.textContent = '';
      jumpList.appendChild(frag);
      const activeId = activeSectionIndex >= 0 && sections[activeSectionIndex]
        ? sections[activeSectionIndex].id
        : '';
      syncJumpActiveItem(activeId);
    }

    function rebuildSections() {
      const headers = Array.from(allPosts.querySelectorAll('.post-group-title'));
      sections = headers.map((header) => {
        const nextEl = header.nextElementSibling;
        const list = nextEl && nextEl.tagName === 'UL' ? nextEl : null;
        return {
          id: header.id || '',
          label: (header.textContent || '').trim(),
          count: list ? list.children.length : 0,
          header,
          list
        };
      });
      activeSectionIndex = -1;
      renderJumpMenu();
    }

    function getOffsetTop(el) {
      return el.getBoundingClientRect().top + window.scrollY;
    }

    function clamp01(val) {
      return val <= 0 ? 0 : (val >= 1 ? 1 : val);
    }

    // 分段线性视觉注意力密度函数 w(u) 在区间 [a, b] 上的解析积分
    // 顶部 (u=0) 权重 0.9，视觉焦点峰值 (u=p) 权重 2.0，底边 (u=1) 权重 0.35
    function integrateAttentionWeight(a, b, p) {
      const w0 = 0.9;
      const wPeak = 2.0;
      const w1 = 0.35;
      let area = 0;
      if (a < p) {
        const x1 = a;
        const x2 = Math.min(b, p);
        const y1 = w0 + (wPeak - w0) * (x1 / p);
        const y2 = w0 + (wPeak - w0) * (x2 / p);
        area += (y1 + y2) * 0.5 * (x2 - x1);
      }
      if (b > p) {
        const x1 = Math.max(a, p);
        const x2 = b;
        const span = Math.max(0.001, 1 - p);
        const y1 = wPeak - (wPeak - w1) * ((x1 - p) / span);
        const y2 = wPeak - (wPeak - w1) * ((x2 - p) / span);
        area += (y1 + y2) * 0.5 * (x2 - x1);
      }
      return area;
    }

    function setIndexTriggerState(nextState) {
      if (!indexTrigger || !indexLabelEl) return;
      const { live, label, sub, animate } = nextState;
      const changed = indexLabelEl.textContent !== label
        || indexTrigger.classList.contains('is-section-live') !== Boolean(live);

      indexTrigger.classList.toggle('is-section-live', Boolean(live));
      indexTrigger.classList.toggle('is-numeric-label', Boolean(live) && /^\d{4}$/.test(label));

      if (indexSubEl && !live) {
        indexSubEl.textContent = sub || '';
      }

      if (!changed) return;
      indexLabelEl.textContent = label;

      if (animate && !prefersReducedMotion() && typeof indexLabelEl.animate === 'function') {
        if (activeLabelAnim) {
          try { activeLabelAnim.cancel(); } catch (e) {}
        }
        activeLabelAnim = indexLabelEl.animate(
          [
            { opacity: 0.42, transform: 'translateY(3px)' },
            { opacity: 1, transform: 'translateY(0)' }
          ],
          { duration: 160, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
        );
      }
    }

    function clearAnchorLock() {
      if (!anchorLock) return;
      clearTimeout(anchorLock.timer);
      anchorLock = null;
    }

    function lockAnchorSection(id) {
      clearAnchorLock();
      const idx = sections.findIndex((s) => s.id === id);
      if (idx < 0) return;
      anchorLock = {
        index: idx,
        timer: setTimeout(() => {
          anchorLock = null;
          updateSectionLabel(false);
        }, 1200)
      };
    }

    function cancelActiveAnimations() {
      activeAnimations.forEach((anim) => {
        try {
          anim.cancel();
        } catch (e) {
          // ignore
        }
      });
      activeAnimations = [];
    }

    function updateTabStates() {
      const isCategory = currentView === 'category';
      dateBtn.classList.toggle('is-active', !isCategory);
      dateBtn.setAttribute('aria-pressed', String(!isCategory));
      categoryBtn.classList.toggle('is-active', isCategory);
      categoryBtn.setAttribute('aria-pressed', String(isCategory));
    }

    function getDefaultSubLabel() {
      if (currentView === 'category') {
        return sections.length ? `${sections.length} 类` : '';
      }
      return yearSpan;
    }

    function updateSectionLabel(animate) {
      const sortRect = sortBar ? sortBar.getBoundingClientRect() : null;
      const isSticky = sortRect
        ? sortRect.top <= 2
        : allPosts.getBoundingClientRect().top <= 0;

      if (sortBar) {
        sortBar.classList.toggle('is-stuck', isSticky);
      }

      if (!sections.length) {
        activeSectionIndex = -1;
        setIndexTriggerState({ live: false, label: defaultLabel, sub: getDefaultSubLabel(), animate: false });
        syncJumpActiveItem('');
        return;
      }

      // 吸顶栏尚未吸顶时显示轻量的目录总览（篇数 · 年份跨度或分类数）
      if (!isSticky) {
        activeSectionIndex = -1;
        setIndexTriggerState({ live: false, label: defaultLabel, sub: getDefaultSubLabel(), animate: Boolean(animate) });
        syncJumpActiveItem('');
        return;
      }

      // 刚通过锚点或速跳选单跳入时短暂锁定目标分组，避免短分组被相邻长分组瞬间覆盖
      if (anchorLock && sections[anchorLock.index]) {
        activeSectionIndex = anchorLock.index;
        const locked = sections[anchorLock.index];
        setIndexTriggerState({ live: true, label: locked.label || defaultLabel, sub: '', animate: Boolean(animate) });
        syncJumpActiveItem(locked.id);
        return;
      }

      const viewTop = Math.max(sortRect ? sortRect.bottom : 0, 0);
      const viewBottom = window.innerHeight || document.documentElement.clientHeight || 800;
      const viewH = Math.max(1, viewBottom - viewTop);

      // 正常阅读焦点在视口上 28%；接近列表尾端时平滑下移至 58%，让底部短分组也能自然激活
      const listBottom = allPosts.getBoundingClientRect().bottom;
      const tailDist = listBottom - viewBottom;
      const tailRatio = clamp01(1 - tailDist / (viewH * 0.45));
      const focalPeak = 0.28 + tailRatio * 0.30;

      let bestIdx = -1;
      let bestScore = 0;
      let currentScore = 0;

      for (let i = 0; i < sections.length; i++) {
        const sec = sections[i];
        const headerRect = sec.header.getBoundingClientRect();
        const secTop = headerRect.top;
        const secBottom = sec.list ? sec.list.getBoundingClientRect().bottom : headerRect.bottom;

        const a = clamp01((secTop - viewTop) / viewH);
        const b = clamp01((secBottom - viewTop) / viewH);
        if (b <= a) continue;

        const score = integrateAttentionWeight(a, b, focalPeak);
        if (i === activeSectionIndex) {
          currentScore = score;
        }
        if (score > bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }

      // 8% 迟滞防抖：当前分组仍在视口内时，新分组需明显成为主体才切换
      if (
        activeSectionIndex >= 0 &&
        currentScore > 0 &&
        bestIdx !== activeSectionIndex &&
        bestScore < currentScore * HYSTERESIS_RATIO
      ) {
        bestIdx = activeSectionIndex;
      }

      if (bestIdx >= 0) {
        activeSectionIndex = bestIdx;
        const activeSec = sections[bestIdx];
        setIndexTriggerState({ live: true, label: activeSec.label || defaultLabel, sub: '', animate: Boolean(animate) });
        syncJumpActiveItem(activeSec.id);
      } else {
        // 极端情况（滚到页脚下方列表已完全离开视口）：保持最后一个已过顶线的分组
        let fallbackIdx = -1;
        for (let i = 0; i < sections.length; i++) {
          if (sections[i].header.getBoundingClientRect().top <= viewTop + 8) {
            fallbackIdx = i;
          }
        }
        activeSectionIndex = fallbackIdx;
        if (fallbackIdx >= 0 && sections[fallbackIdx]) {
          const fallbackSec = sections[fallbackIdx];
          setIndexTriggerState({ live: true, label: fallbackSec.label || defaultLabel, sub: '', animate: Boolean(animate) });
          syncJumpActiveItem(fallbackSec.id);
        } else {
          setIndexTriggerState({ live: false, label: defaultLabel, sub: getDefaultSubLabel(), animate: Boolean(animate) });
          syncJumpActiveItem('');
        }
      }
    }

    function scheduleSectionUpdate() {
      if (scrollRafId) return;
      scrollRafId = requestAnimationFrame(() => {
        scrollRafId = 0;
        updateSectionLabel(true);
        if (!supportsAnchorPos && isJumpOpen()) {
          positionJumpPopover();
        }
      });
    }

    function fetchPosts() {
      if (sharedPostsCache) return Promise.resolve(sharedPostsCache);
      if (sharedFetchPromise) return sharedFetchPromise;
      sharedFetchPromise = fetch(`${baseUrl}/blog/posts.json`)
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json();
        })
        .then((data) => {
          sharedPostsCache = data;
          return data;
        })
        .catch((err) => {
          sharedFetchPromise = null;
          throw err;
        });
      return sharedFetchPromise;
    }

    function prefetchPostsOnIdle() {
      const run = () => {
        fetchPosts().catch(() => {});
      };
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(run, { timeout: 1500 });
      } else {
        setTimeout(run, 300);
      }
    }

    function stripInlineBr(text) {
      return String(text || '').replace(/<br\s*\/?>/gi, ' ').replace(/\s{2,}/g, ' ').trim();
    }

    function createPostItem(post, index, isCategoryView) {
      const li = document.createElement('li');
      li.id = `index-post-${index}`;
      li.className = 'single-post';
      li.dataset.postUrl = post.url || '';

      const dateEl = document.createElement('div');
      dateEl.className = 'date';
      if (isCategoryView) {
        dateEl.setAttribute('day', post.day || '');
        dateEl.textContent = post.ym || '';
      } else {
        dateEl.textContent = post.md || '';
      }

      const titleWrap = document.createElement('div');
      titleWrap.className = 'title';
      const link = document.createElement('a');
      link.href = post.url || '#';
      if (post.titlehtml) {
        link.innerHTML = post.titlehtml;
      } else {
        link.textContent = stripInlineBr(post.title);
      }
      titleWrap.appendChild(link);

      const descEl = document.createElement('div');
      descEl.className = 'description';
      if (post.description) {
        const descSpan = document.createElement('span');
        descSpan.className = 'vt-desc-text';
        descSpan.textContent = stripInlineBr(post.description);
        descEl.appendChild(descSpan);
      }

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

    function captureFirstRects() {
      const map = new Map();
      const vh = window.innerHeight;
      const items = allPosts.querySelectorAll('.single-post[data-post-url]');
      for (let i = 0; i < items.length; i++) {
        const el = items[i];
        const url = el.dataset.postUrl;
        if (!url) continue;
        const rect = el.getBoundingClientRect();
        map.set(url, {
          left: rect.left,
          top: rect.top,
          visible: rect.bottom > -120 && rect.top < vh + 120
        });
      }
      return map;
    }

    // 用同一条连续单峰曲线 p(t) 和高度包络 lift = sin(π·p) 采样出卡片、纸底、投影三套严丝合缝的关键帧
    function sampleContinuousFlight(params) {
      const {
        startX, startY, endX, endY,
        arcX, maxBankZ, maxPitchX, maxRollY,
        maxScaleBoost, mode
      } = params;

      const cardFrames = [];
      const paperFrames = [];
      const shadowFrames = [];

      for (let step = 0; step <= FLIGHT_STEPS; step++) {
        const t = step / FLIGHT_STEPS;
        const p = flightEase(t);
        // 空间高度基于真实时间 t 对称包络，避免后半段减速期卡片和投影过早消失
        const lift = Math.sin(Math.PI * t);

        const x = startX + (endX - startX) * p + arcX * lift;
        const y = startY + (endY - startY) * p;
        const z = 36 * lift;
        const scale = 1 + maxScaleBoost * lift;
        const rotZ = maxBankZ * lift;
        const rotX = maxPitchX * lift;
        const rotY = maxRollY * lift;

        let cardOpacity = 1;
        if (mode === 'enter') {
          cardOpacity = Math.min(1, t / 0.25);
        } else if (mode === 'exit') {
          cardOpacity = t >= 0.96 ? 0 : Math.max(0, 1 - Math.max(0, (t - 0.35) / 0.58));
        }

        const isFinalExitSnap = mode === 'exit' && step === FLIGHT_STEPS;
        if (isFinalExitSnap) {
          cardFrames.push({
            transform: 'perspective(1100px) translate3d(0, 0, 0) scale(1)',
            opacity: 1,
            offset: 1
          });
          paperFrames.push({ opacity: 0, offset: 1 });
          shadowFrames.push({
            opacity: 0,
            transform: 'translate3d(0, 0, 0) scale(0.96)',
            offset: 1
          });
          continue;
        }

        cardFrames.push({
          transform: `perspective(1100px) translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, ${z.toFixed(1)}px) rotateZ(${rotZ.toFixed(2)}deg) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale(${scale.toFixed(4)})`,
          opacity: Number(cardOpacity.toFixed(3)),
          offset: t
        });

        // 纸面底衬和投影全程保持饱满可见，在最后 10% 贴地瞬间迅速收紧归零
        const paperAlpha = Math.pow(lift, 0.45) * cardOpacity;
        const shadowAlpha = Math.pow(lift, 0.7) * 0.9 * cardOpacity;
        const shadowShiftY = 16 * lift;
        const shadowShiftX = -arcX * 0.04 * lift;
        const shadowScale = 0.97 + 0.05 * lift;

        paperFrames.push({
          opacity: Number(paperAlpha.toFixed(3)),
          offset: t
        });

        shadowFrames.push({
          opacity: Number(shadowAlpha.toFixed(3)),
          transform: `translate3d(${shadowShiftX.toFixed(1)}px, ${shadowShiftY.toFixed(1)}px, 0) scale(${shadowScale.toFixed(3)})`,
          offset: t
        });
      }

      return { cardFrames, paperFrames, shadowFrames };
    }

    function playFlipAnimation(firstRects, token) {
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      const isNarrow = vw < 768;
      const maxArcX = isNarrow ? 42 : Math.min(130, Math.max(68, (vw - 700) * 0.3 + 55));

      const newItems = Array.from(allPosts.querySelectorAll('.single-post[data-post-url]'));
      const newHeaders = Array.from(allPosts.querySelectorAll('.post-group-title'));

      // Phase 1: 纯批量读取布局（零 DOM 写入，杜绝首帧重排卡顿）
      const flightJobs = [];
      for (let i = 0; i < newItems.length; i++) {
        const el = newItems[i];
        const first = firstRects.get(el.dataset.postUrl);
        if (!first) continue;

        const last = el.getBoundingClientRect();
        const isNowVisible = last.bottom > -120 && last.top < vh + 120;
        const wasVisible = first.visible;
        if (!wasVisible && !isNowVisible) continue;

        const dx = first.left - last.left;
        const dy = first.top - last.top;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;

        flightJobs.push({ el, dx, dy, wasVisible, isNowVisible });
      }

      const headerJobs = [];
      for (let i = 0; i < newHeaders.length; i++) {
        const h2 = newHeaders[i];
        const rect = h2.getBoundingClientRect();
        if (rect.bottom >= -80 && rect.top <= vh + 80) {
          headerJobs.push(h2);
        }
      }

      // Phase 2: 纯批量写入与启动连续单峰 3D 飞行动画
      let maxEndTime = 0;
      flightJobs.forEach((job, order) => {
        const { el, dx, dy, wasVisible, isNowVisible } = job;
        const side = order % 2 === 0 ? 1 : -1;
        const stagger = Math.min(order * 18, 200);
        let duration;
        let sampled;

        if (wasVisible && isNowVisible) {
          const dist = Math.hypot(dx, dy);
          const ratio = Math.min(1, 0.4 + dist / 900);
          duration = Math.round(Math.min(900, Math.max(680, 620 + dist * 0.34)));
          sampled = sampleContinuousFlight({
            startX: dx,
            startY: dy,
            endX: 0,
            endY: 0,
            arcX: side * maxArcX * ratio,
            maxBankZ: side * (3 + ratio * 2.5),
            maxPitchX: 6 + ratio * 5,
            maxRollY: -side * (6 + ratio * 5),
            maxScaleBoost: 0.038,
            mode: 'stay'
          });
        } else if (!wasVisible && isNowVisible) {
          const sign = Math.sign(dy) || 1;
          duration = 800;
          sampled = sampleContinuousFlight({
            startX: side * (isNarrow ? 36 : 95),
            startY: sign * Math.min(Math.abs(dy), vh * 0.78),
            endX: 0,
            endY: 0,
            arcX: side * (isNarrow ? 18 : 48),
            maxBankZ: side * 4.5,
            maxPitchX: sign * 8,
            maxRollY: -side * 8,
            maxScaleBoost: 0.025,
            mode: 'enter'
          });
        } else {
          const sign = Math.sign(dy) || 1;
          duration = 720;
          sampled = sampleContinuousFlight({
            startX: dx,
            startY: dy,
            endX: dx + side * (isNarrow ? 45 : 115),
            endY: dy - sign * Math.min(Math.abs(dy), 480),
            arcX: side * (isNarrow ? 16 : 40),
            maxBankZ: -side * 5,
            maxPitchX: 7,
            maxRollY: side * 9,
            maxScaleBoost: 0.02,
            mode: 'exit'
          });
        }

        el.classList.add('is-flying');

        const timing = {
          duration,
          delay: stagger,
          easing: 'linear',
          fill: 'backwards'
        };

        const cardAnim = el.animate(sampled.cardFrames, timing);
        activeAnimations.push(cardAnim);

        try {
          const paperAnim = el.animate(sampled.paperFrames, { ...timing, pseudoElement: '::before' });
          const shadowAnim = el.animate(sampled.shadowFrames, { ...timing, pseudoElement: '::after' });
          activeAnimations.push(paperAnim, shadowAnim);
        } catch (e) {
          // 极少数不支持 WAAPI pseudoElement 的旧浏览器静默降级为纯卡片飞行
        }

        maxEndTime = Math.max(maxEndTime, duration + stagger);

        const cleanup = () => {
          el.classList.remove('is-flying');
        };
        cardAnim.onfinish = cleanup;
        cardAnim.oncancel = cleanup;
      });

      // 分组标题在卡片接近落位时从左侧轻柔浮现
      headerJobs.forEach((h2, idx) => {
        const delay = 180 + Math.min(idx * 45, 220);
        const anim = h2.animate(
          [
            { opacity: 0, transform: 'translate3d(-18px, 0, 0)' },
            { opacity: 1, transform: 'translate3d(0, 0, 0)' }
          ],
          {
            duration: 420,
            delay,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'backwards'
          }
        );
        maxEndTime = Math.max(maxEndTime, delay + 420);
        activeAnimations.push(anim);
      });

      setTimeout(() => {
        if (token === switchToken) {
          allPosts.style.minHeight = '';
        }
      }, maxEndTime + 60);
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
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    }

    function scrollToListTop() {
      const topOfPosts = getOffsetTop(allPosts) - 60;
      if (window.scrollY > topOfPosts + 120) {
        window.scrollTo({
          top: Math.max(0, topOfPosts),
          behavior: prefersReducedMotion() ? 'auto' : 'smooth'
        });
      }
    }

    function applySwitchedPosts(posts, targetView, opts, token, canFlip) {
      if (token !== switchToken) return;

      const firstRects = canFlip ? captureFirstRects() : null;
      const prevHeight = allPosts.offsetHeight;

      cancelActiveAnimations();

      if (canFlip) {
        allPosts.style.minHeight = prevHeight + 'px';
      }

      const nextContent = targetView === 'category'
        ? buildCategoryView(posts)
        : buildDateView(posts);

      allPosts.textContent = '';
      allPosts.appendChild(nextContent);
      currentView = targetView;
      clearAnchorLock();
      rebuildSections();
      updateTabStates();

      if (!opts.skipUrlUpdate) {
        updateUrl(targetView, Boolean(opts.scrollToId));
      }

      if (opts.scrollToId) {
        allPosts.style.minHeight = '';
        scrollToAnchor(opts.scrollToId, Boolean(opts.skipAnimation));
        updateSectionLabel(false);
        return;
      }

      if (opts.scrollToTop !== false) {
        const topOfPosts = Math.max(0, getOffsetTop(allPosts) - 60);
        if (window.scrollY > topOfPosts + 120) {
          window.scrollTo({ top: topOfPosts, behavior: 'auto' });
        }
      }

      updateSectionLabel(false);

      if (canFlip && firstRects && firstRects.size > 0) {
        playFlipAnimation(firstRects, token);
      } else {
        allPosts.style.minHeight = '';
      }
    }

    function switchView(targetView, options) {
      const opts = options || {};
      if (targetView === currentView && !opts.force) {
        if (opts.scrollToId) {
          scrollToAnchor(opts.scrollToId, Boolean(opts.skipAnimation));
        } else if (opts.scrollToTop !== false) {
          scrollToListTop();
        }
        return;
      }

      const token = ++switchToken;
      const canFlip = !opts.skipAnimation
        && !prefersReducedMotion()
        && typeof Element.prototype.animate === 'function';

      if (sharedPostsCache) {
        applySwitchedPosts(sharedPostsCache, targetView, opts, token, canFlip);
        return;
      }

      fetchPosts()
        .then((posts) => {
          applySwitchedPosts(posts, targetView, opts, token, canFlip);
        })
        .catch((err) => {
          console.error('Failed to switch blog view:', err);
          cancelActiveAnimations();
          allPosts.style.minHeight = '';
          updateTabStates();
          updateSectionLabel(false);
        });
    }

    function scrollToAnchor(id, instant) {
      if (!id) return;
      const target = document.getElementById(id);
      if (!target) return;
      lockAnchorSection(id);
      target.scrollIntoView({ behavior: (instant || prefersReducedMotion()) ? 'auto' : 'smooth' });
      setTimeout(() => updateSectionLabel(false), instant ? 60 : 350);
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
        switchView('category', { scrollToTop: false, skipAnimation: true });
        return;
      }

      if (hash && !document.getElementById(hash)) {
        switchView('category', { scrollToId: hash, skipUrlUpdate: true, skipAnimation: true });
        return;
      }

      if (params.get('view') === 'category') {
        switchView('category', { scrollToId: hash || '', skipUrlUpdate: true, scrollToTop: false, skipAnimation: true });
      }
    }

    const onDateClick = () => {
      closeJumpPopover();
      switchView('date');
    };
    const onCategoryClick = () => {
      closeJumpPopover();
      switchView('category');
    };
    dateBtn.addEventListener('click', onDateClick);
    categoryBtn.addEventListener('click', onCategoryClick);

    const onJumpListClick = (e) => {
      const item = e.target && e.target.closest ? e.target.closest('.post-jump-item') : null;
      if (!item) return;
      const targetId = item.dataset.targetId;
      closeJumpPopover();
      if (targetId) {
        scrollToAnchor(targetId, false);
      }
    };
    if (jumpList) {
      jumpList.addEventListener('click', onJumpListClick);
    }

    const onJumpTopClick = () => {
      closeJumpPopover();
      window.scrollTo({
        top: 0,
        behavior: prefersReducedMotion() ? 'auto' : 'smooth'
      });
    };
    if (jumpTopBtn) {
      jumpTopBtn.addEventListener('click', onJumpTopClick);
    }

    const onPopoverBeforeToggle = (e) => {
      if (!indexTrigger) return;
      const opening = e.newState === 'open';
      indexTrigger.setAttribute('aria-expanded', String(opening));
      if (opening && !supportsAnchorPos) {
        requestAnimationFrame(positionJumpPopover);
      }
    };

    const onPopoverToggle = (e) => {
      if (!indexTrigger) return;
      const open = e.newState === 'open';
      indexTrigger.setAttribute('aria-expanded', String(open));
      if (open && !supportsAnchorPos) {
        positionJumpPopover();
      }
    };

    const onFallbackTriggerClick = (e) => {
      if (!jumpPopover || !indexTrigger) return;
      e.preventDefault();
      const willOpen = !jumpPopover.classList.contains('is-fallback-open');
      jumpPopover.classList.toggle('is-fallback-open', willOpen);
      indexTrigger.setAttribute('aria-expanded', String(willOpen));
      if (willOpen) {
        positionJumpPopover();
      }
    };

    const onFallbackOutsideClick = (e) => {
      if (!isJumpOpen() || !jumpPopover || !indexTrigger) return;
      if (jumpPopover.contains(e.target) || indexTrigger.contains(e.target)) return;
      closeJumpPopover();
    };

    const onFallbackKeydown = (e) => {
      if (e.key === 'Escape' && isJumpOpen()) {
        closeJumpPopover();
        if (indexTrigger) indexTrigger.focus();
      }
    };

    if (jumpPopover && supportsNativePopover) {
      jumpPopover.addEventListener('beforetoggle', onPopoverBeforeToggle);
      jumpPopover.addEventListener('toggle', onPopoverToggle);
    } else if (jumpPopover && indexTrigger) {
      indexTrigger.addEventListener('click', onFallbackTriggerClick);
      document.addEventListener('click', onFallbackOutsideClick);
      document.addEventListener('keydown', onFallbackKeydown);
    }

    if (sortBar && typeof IntersectionObserver === 'function') {
      stickyObserver = new IntersectionObserver(
        ([entry]) => {
          if (!entry) return;
          const stuck = entry.boundingClientRect.top <= 2 && entry.intersectionRatio < 1;
          sortBar.classList.toggle('is-stuck', stuck);
        },
        {
          threshold: [1],
          rootMargin: '-1px 0px 0px 0px'
        }
      );
      stickyObserver.observe(sortBar);
    }

    const onHashChange = () => {
      const hash = decodeHash();
      if (!hash) return;
      if (hash === 'sort-by-date') {
        switchView('date');
      } else if (hash === 'sort-by-category') {
        switchView('category');
      } else if (!document.getElementById(hash)) {
        switchView('category', { scrollToId: hash, skipUrlUpdate: true });
      }
    };

    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('wheel', clearAnchorLock, { passive: true });
    window.addEventListener('touchmove', clearAnchorLock, { passive: true });
    window.addEventListener('scroll', scheduleSectionUpdate, { passive: true });
    window.addEventListener('resize', scheduleSectionUpdate, { passive: true });

    activeCleanup = () => {
      switchToken++;
      cancelActiveAnimations();
      clearAnchorLock();
      closeJumpPopover();
      if (scrollRafId) {
        cancelAnimationFrame(scrollRafId);
        scrollRafId = 0;
      }
      if (activeLabelAnim) {
        try { activeLabelAnim.cancel(); } catch (e) {}
        activeLabelAnim = null;
      }
      if (stickyObserver) {
        stickyObserver.disconnect();
        stickyObserver = null;
      }
      dateBtn.removeEventListener('click', onDateClick);
      categoryBtn.removeEventListener('click', onCategoryClick);
      if (jumpList) jumpList.removeEventListener('click', onJumpListClick);
      if (jumpTopBtn) jumpTopBtn.removeEventListener('click', onJumpTopClick);
      if (jumpPopover && supportsNativePopover) {
        jumpPopover.removeEventListener('beforetoggle', onPopoverBeforeToggle);
        jumpPopover.removeEventListener('toggle', onPopoverToggle);
      } else if (jumpPopover && indexTrigger) {
        indexTrigger.removeEventListener('click', onFallbackTriggerClick);
        document.removeEventListener('click', onFallbackOutsideClick);
        document.removeEventListener('keydown', onFallbackKeydown);
      }
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('wheel', clearAnchorLock);
      window.removeEventListener('touchmove', clearAnchorLock);
      window.removeEventListener('scroll', scheduleSectionUpdate);
      window.removeEventListener('resize', scheduleSectionUpdate);
    };

    rebuildSections();
    updateTabStates();
    handleInitialRoute();
    updateSectionLabel(false);
    prefetchPostsOnIdle();
  }

  window.registerPostHeaders = registerPostHeaders;
  window.destroyPostHeaders = destroyPostHeaders;
})();
