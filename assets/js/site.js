let scrollPercentBound = false;

function registerScrollPercent() {
  if (scrollPercentBound) return;
  const contentWrapper = document.querySelector('.content-wrapper');
  if (!contentWrapper) return;

  // 支持 CSS 原生 Scroll-Driven Animation 时完全交给合成线程驱动，0 JS 滚动开销
  if (window.CSS && typeof window.CSS.supports === 'function' && window.CSS.supports('animation-timeline', 'scroll()')) {
    scrollPercentBound = true;
    return;
  }

  scrollPercentBound = true;
  const handleScroll = throttle(() => {
    const readingProgressBar = document.querySelector('.reading-progress-bar');
    if (!readingProgressBar) return;
    const docHeight = contentWrapper.offsetHeight;
    const winHeight = window.innerHeight;
    const contentVisibilityHeight = docHeight > winHeight
      ? docHeight - winHeight
      : document.documentElement.scrollHeight - winHeight;

    if (contentVisibilityHeight <= 0) {
      readingProgressBar.style.width = '0%';
      return;
    }

    const scrollPercent = Math.max(0, Math.min((100 * window.scrollY) / contentVisibilityHeight, 100));
    readingProgressBar.style.width = scrollPercent.toFixed(2) + '%';
  }, CONFIG.SCROLL_THROTTLE);

  window.addEventListener('scroll', handleScroll, { passive: true });
}

function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    return navigator.clipboard.writeText(text);
  }
  return new Promise((resolve, reject) => {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      resolve();
    } catch (err) {
      reject(err);
    } finally {
      document.body.removeChild(ta);
    }
  });
}

function initHeadingAnchors() {
  const headings = Array.from(
    document.querySelectorAll('.post h2, .post h3, .thought-content h2, .thought-content h3, .project-content h2, .project-content h3')
  );
  if (!headings.length) return;

  const usedIds = new Set();
  document.querySelectorAll('[id]').forEach((el) => {
    if (el.id) usedIds.add(el.id);
  });

  headings.forEach((heading, idx) => {
    if (heading.querySelector('.heading-anchor')) return;
    if (!heading.textContent || !heading.textContent.trim()) return;

    let id = (heading.getAttribute('id') || '').trim();
    if (!id) {
      let candidate = `section-${idx + 1}`;
      let suffix = 2;
      while (usedIds.has(candidate)) {
        candidate = `section-${idx + 1}-${suffix++}`;
      }
      id = candidate;
      heading.id = id;
      usedIds.add(id);
    }

    const encodedHash = `#${encodeURIComponent(id)}`;
    const shareHash = /\s/.test(id) ? encodedHash : `#${id}`;

    const anchor = document.createElement('a');
    anchor.className = 'heading-anchor';
    anchor.href = encodedHash;
    anchor.setAttribute('aria-label', '复制该段落直达链接');
    anchor.title = '复制该段落直达链接';
    anchor.textContent = '#';

    let resetTimer = null;
    anchor.addEventListener('click', (e) => {
      e.preventDefault();
      if (window.history && typeof window.history.replaceState === 'function') {
        try {
          window.history.replaceState(window.history.state, '', encodedHash);
        } catch (err) {
          // ignore history restrictions
        }
      }

      const fullUrl = `${window.location.origin}${window.location.pathname}${shareHash}`;
      copyTextToClipboard(fullUrl)
        .then(() => {
          clearTimeout(resetTimer);
          anchor.classList.add('is-copied');
          anchor.textContent = '已复制';
          resetTimer = setTimeout(() => {
            anchor.classList.remove('is-copied');
            anchor.textContent = '#';
          }, 1500);
        })
        .catch(() => {
          window.location.hash = encodedHash;
        });
    });

    heading.appendChild(anchor);
  });
}

function initBackToTop() {
  const btn = document.getElementById('back-to-top');
  if (!btn) return;

  let visible = false;

  const updateVisibility = () => {
    const threshold = Math.max(480, window.innerHeight * 0.75);
    const shouldShow = window.scrollY > threshold;
    if (shouldShow === visible) return;
    visible = shouldShow;
    btn.classList.toggle('is-visible', visible);
    btn.setAttribute('aria-hidden', String(!visible));
  };

  const handleScroll = throttle(updateVisibility, CONFIG.SCROLL_THROTTLE);
  window.addEventListener('scroll', handleScroll, { passive: true });
  window.addEventListener('resize', handleScroll, { passive: true });
  window.syncBackToTop = updateVisibility;
  updateVisibility();

  btn.addEventListener('click', () => {
    const behavior = (typeof prefersReducedMotion === 'function' && prefersReducedMotion())
      ? 'auto'
      : 'smooth';
    window.scrollTo({ top: 0, behavior });
  });
}

function initHoverPrefetch() {
  // Chrome/Edge 已使用原生 <script type="speculationrules">，此处仅作 Safari / Firefox 降级
  if (typeof HTMLScriptElement !== 'undefined' &&
      typeof HTMLScriptElement.supports === 'function' &&
      HTMLScriptElement.supports('speculationrules')) {
    return;
  }

  const conn = navigator.connection;
  if (conn && (conn.saveData || /(^|-)2g$/i.test(conn.effectiveType || ''))) {
    return;
  }

  const MAX_PREFETCH = 16;
  const HOVER_DELAY_MS = 65;
  const EXCLUDED_PATH = /^\/(assets\/(?!html\/)|feed\.|search\.json|preview\.json|sitemap\.xml|robots\.txt)/i;
  const prefetched = new Set();
  const supportsLinkPrefetch = (() => {
    try {
      const l = document.createElement('link');
      return Boolean(l.relList && typeof l.relList.supports === 'function' && l.relList.supports('prefetch'));
    } catch (e) {
      return false;
    }
  })();

  let hoverTimer = null;
  let pendingAnchor = null;

  function resolveEligibleUrl(anchor) {
    if (!anchor || anchor.hasAttribute('download') || anchor.hasAttribute('data-no-prefetch')) return null;
    if (anchor.target && anchor.target !== '_self') return null;
    const rawHref = anchor.getAttribute('href');
    if (!rawHref || rawHref.startsWith('#')) return null;

    let url;
    try {
      url = new URL(anchor.href, window.location.origin);
    } catch (e) {
      return null;
    }

    if (url.origin !== window.location.origin) return null;
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.pathname === window.location.pathname && url.search === window.location.search) return null;
    if (EXCLUDED_PATH.test(url.pathname)) return null;

    url.hash = '';
    return url.href;
  }

  function triggerPrefetch(anchor) {
    if (prefetched.size >= MAX_PREFETCH) return;
    const href = resolveEligibleUrl(anchor);
    if (!href || prefetched.has(href)) return;
    prefetched.add(href);

    if (supportsLinkPrefetch) {
      const link = document.createElement('link');
      link.rel = 'prefetch';
      link.as = 'document';
      link.href = href;
      document.head.appendChild(link);
    } else if (typeof window.fetch === 'function') {
      // Safari 等未启用 link[rel=prefetch] 的浏览器：低优先级同源拉取以命中 HTTP 缓存
      window.fetch(href, {
        credentials: 'same-origin',
        priority: 'low',
        headers: { Accept: 'text/html,application/xhtml+xml' }
      }).catch(() => {});
    }
  }

  function cancelPending() {
    clearTimeout(hoverTimer);
    hoverTimer = null;
    pendingAnchor = null;
  }

  document.addEventListener('pointerover', (e) => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    const anchor = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!anchor || anchor === pendingAnchor) return;
    cancelPending();
    if (!resolveEligibleUrl(anchor)) return;
    pendingAnchor = anchor;
    hoverTimer = setTimeout(() => {
      const target = pendingAnchor;
      pendingAnchor = null;
      hoverTimer = null;
      if (target && target.isConnected) {
        triggerPrefetch(target);
      }
    }, HOVER_DELAY_MS);
  }, { passive: true });

  document.addEventListener('pointerout', (e) => {
    if (!pendingAnchor) return;
    const related = e.relatedTarget;
    if (related && pendingAnchor.contains(related)) return;
    cancelPending();
  }, { passive: true });

  document.addEventListener('touchstart', (e) => {
    const anchor = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (anchor) triggerPrefetch(anchor);
  }, { passive: true });

  document.addEventListener('focusin', (e) => {
    const anchor = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (anchor) triggerPrefetch(anchor);
  }, { passive: true });
}

function initDynamicCardLighting() {
  const cards = Array.from(
    document.querySelectorAll('.photo .photo-cover-link, .photo .photo-hero-card, .photo-list .photo-item-card, .project-single-image')
  );
  if (!cards.length) return;
  if (typeof prefersReducedMotion === 'function' && prefersReducedMotion()) return;
  if (window.matchMedia && !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

  cards.forEach((card) => {
    if (card.dataset.lightBound === '1') return;
    card.dataset.lightBound = '1';
    const maxTilt = card.classList.contains('photo-hero-card')
      ? 0.9
      : (card.classList.contains('photo-item-card') ? 1.1 : 1.6);
    let rafId = 0;
    let lastX = 0;
    let lastY = 0;

    function applyLight() {
      rafId = 0;
      const rect = card.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const nx = Math.max(-1, Math.min(1, ((lastX - rect.left) / rect.width) * 2 - 1));
      const ny = Math.max(-1, Math.min(1, ((lastY - rect.top) / rect.height) * 2 - 1));

      // 按压角微微下沉、对角轻抬，投影顺势向抬起侧拉长，整张纸面随倾角承接宽幅环境漫反射
      const rx = (-ny * maxTilt).toFixed(2);
      const ry = (nx * maxTilt).toFixed(2);
      const sx = (-nx * 1.05).toFixed(3);
      const sy = (-ny * 0.9 + 0.42).toFixed(3);
      const sheenAngle = (135 + nx * 32 - ny * 26).toFixed(1);

      card.classList.add('is-light-tracking');
      card.style.setProperty('--rx', `${rx}deg`);
      card.style.setProperty('--ry', `${ry}deg`);
      card.style.setProperty('--sx', sx);
      card.style.setProperty('--sy', sy);
      card.style.setProperty('--sheen-angle', `${sheenAngle}deg`);
      card.style.setProperty('--glare-opacity', '1');
    }

    function resetLight() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      card.classList.remove('is-light-tracking');
      card.style.removeProperty('--rx');
      card.style.removeProperty('--ry');
      card.style.removeProperty('--sx');
      card.style.removeProperty('--sy');
      card.style.removeProperty('--sheen-angle');
      card.style.removeProperty('--glare-opacity');
    }

    card.addEventListener('pointermove', (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      lastX = e.clientX;
      lastY = e.clientY;
      if (!rafId) {
        rafId = requestAnimationFrame(applyLight);
      }
    }, { passive: true });

    card.addEventListener('pointerleave', resetLight, { passive: true });
    card.addEventListener('pointerdown', resetLight, { passive: true });
  });
}

let linkPreviewsBound = false;

function initLinkPreviews() {
  if (linkPreviewsBound) return;
  if (window.matchMedia && !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const mainEl = document.getElementById('main-content');
  if (!mainEl || (!mainEl.classList.contains('main-text') && !mainEl.classList.contains('photolist-wrapper'))) return;
  linkPreviewsBound = true;

  const SHOW_DELAY_MS = 300;
  const HIDE_DELAY_MS = 90;
  const EXCLUDED_PATH = /^\/(assets\/(?!html\/)|feed\.|search\.json|preview\.json|sitemap\.xml|robots\.txt)/i;
  const PROSE_SELECTOR = '.post a[href], .thought-content a[href], .project-content a[href], .main-text > p a[href], .home-fold-body a[href], .colophon-page a[href], .photolist-wrapper a[href], .home-pulse-post-link';
  const SKIP_SELECTOR = '.heading-anchor, .post-tags a, .post-series a, .post-nav a, .sns a, .notfound-action, [download], [data-no-preview]';

  const baseUrl = (document.getElementById('search-toggle') && document.getElementById('search-toggle').dataset.baseurl) || '';
  let indexPromise = null;
  let indexMap = null;
  let popoverEl = null;
  let supportsPopover = false;
  let showTimer = null;
  let hideTimer = null;
  let activeAnchor = null;
  let lastPointerY = 0;

  function normalizeKey(pathname) {
    let p = pathname || '/';
    try {
      p = decodeURIComponent(p);
    } catch (e) {
      // keep raw
    }
    p = p.replace(/\/index\.html$/i, '');
    p = p.replace(/\/+$/, '') || '/';
    return p;
  }

  function loadPreviewIndex() {
    if (indexMap) return Promise.resolve(indexMap);
    if (indexPromise) return indexPromise;
    indexPromise = fetch(`${baseUrl}/preview.json`, { credentials: 'same-origin' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((raw) => {
        const map = new Map();
        Object.keys(raw || {}).forEach((k) => {
          map.set(normalizeKey(k), raw[k]);
        });
        indexMap = map;
        return map;
      })
      .catch(() => {
        indexPromise = null;
        return null;
      });
    return indexPromise;
  }

  function ensurePopover() {
    if (popoverEl) return popoverEl;
    popoverEl = document.createElement('div');
    popoverEl.className = 'link-preview-popover';
    popoverEl.setAttribute('role', 'tooltip');
    popoverEl.setAttribute('aria-hidden', 'true');
    if (typeof popoverEl.showPopover === 'function') {
      popoverEl.setAttribute('popover', 'manual');
      supportsPopover = true;
    } else {
      popoverEl.hidden = true;
    }
    document.body.appendChild(popoverEl);
    return popoverEl;
  }

  function resolveInternalKey(anchor) {
    if (!anchor || !anchor.matches || !anchor.matches(PROSE_SELECTOR)) return null;
    if (anchor.matches(SKIP_SELECTOR)) return null;
    if (anchor.querySelector('img, svg')) return null;
    const rawHref = anchor.getAttribute('href');
    if (!rawHref || rawHref.startsWith('#')) return null;

    let url;
    try {
      url = new URL(anchor.href, window.location.origin);
    } catch (e) {
      return null;
    }
    if (url.origin !== window.location.origin) return null;
    if (EXCLUDED_PATH.test(url.pathname)) return null;

    const targetKey = normalizeKey(url.pathname);
    const currentKey = normalizeKey(window.location.pathname);
    if (targetKey === currentKey) return null;
    return targetKey;
  }

  function getAnchorRectNearPointer(anchor, pointerY) {
    const rects = anchor.getClientRects();
    if (!rects || rects.length <= 1) return anchor.getBoundingClientRect();
    let best = rects[0];
    let bestDist = Infinity;
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      if (!r.width || !r.height) continue;
      const midY = (r.top + r.bottom) / 2;
      const dist = Math.abs(midY - pointerY);
      if (dist < bestDist) {
        bestDist = dist;
        best = r;
      }
    }
    return best;
  }

  function renderPopoverContent(el, item) {
    el.textContent = '';

    const eyebrow = document.createElement('div');
    eyebrow.className = 'link-preview-eyebrow';

    const parts = [];
    if (item.t) {
      const typeSpan = document.createElement('span');
      typeSpan.className = 'link-preview-type';
      typeSpan.textContent = item.t;
      parts.push(typeSpan);
    }
    if (item.date) parts.push(document.createTextNode(item.date));
    if (item.meta) parts.push(document.createTextNode(item.meta));

    parts.forEach((node, idx) => {
      if (idx > 0) {
        const sep = document.createElement('span');
        sep.className = 'link-preview-sep';
        sep.textContent = '·';
        eyebrow.appendChild(sep);
      }
      eyebrow.appendChild(node);
    });
    if (parts.length) el.appendChild(eyebrow);

    const title = document.createElement('div');
    title.className = 'link-preview-title';
    title.textContent = item.title || '';
    el.appendChild(title);

    if (item.desc) {
      const desc = document.createElement('p');
      desc.className = 'link-preview-desc';
      desc.textContent = item.desc;
      el.appendChild(desc);
    }
  }

  function positionPopover(el, anchor) {
    const rect = getAnchorRectNearPointer(anchor, lastPointerY);
    const vw = window.innerWidth || document.documentElement.clientWidth;
    const vh = window.innerHeight || document.documentElement.clientHeight;
    const margin = 14;
    const gap = 10;

    const cardRect = el.getBoundingClientRect();
    const cardW = cardRect.width || 300;
    const cardH = cardRect.height || 110;

    let left = rect.left + (rect.width - cardW) / 2;
    left = Math.max(margin, Math.min(vw - cardW - margin, left));

    let placement = 'above';
    let top = rect.top - cardH - gap;
    if (top < margin && rect.bottom + gap + cardH <= vh - margin) {
      placement = 'below';
      top = rect.bottom + gap;
    } else if (top < margin) {
      placement = rect.top > vh - rect.bottom ? 'above' : 'below';
      top = placement === 'above'
        ? Math.max(margin, rect.top - cardH - gap)
        : Math.min(vh - cardH - margin, rect.bottom + gap);
    }

    el.dataset.placement = placement;
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  }

  function hidePreview(immediate) {
    clearTimeout(showTimer);
    showTimer = null;
    clearTimeout(hideTimer);
    const doHide = () => {
      hideTimer = null;
      activeAnchor = null;
      if (!popoverEl) return;
      popoverEl.classList.remove('is-open');
      popoverEl.setAttribute('aria-hidden', 'true');
      if (supportsPopover) {
        try {
          if (popoverEl.matches(':popover-open')) {
            popoverEl.hidePopover();
          }
        } catch (e) {}
      } else {
        popoverEl.hidden = true;
      }
    };
    if (immediate) {
      doHide();
    } else {
      hideTimer = setTimeout(doHide, HIDE_DELAY_MS);
    }
  }

  function showPreviewFor(anchor, key) {
    loadPreviewIndex().then((map) => {
      if (!map || activeAnchor !== anchor || !anchor.isConnected) return;
      const item = map.get(key);
      if (!item || !item.title) return;

      const el = ensurePopover();
      renderPopoverContent(el, item);
      el.setAttribute('aria-hidden', 'false');

      if (supportsPopover) {
        try {
          if (!el.matches(':popover-open')) {
            el.showPopover();
          }
        } catch (e) {}
      } else {
        el.hidden = false;
      }

      positionPopover(el, anchor);
      el.classList.add('is-open');
    });
  }

  mainEl.addEventListener('pointerover', (e) => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    const anchor = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!anchor) return;
    const key = resolveInternalKey(anchor);
    if (!key) return;

    lastPointerY = e.clientY;
    clearTimeout(hideTimer);
    hideTimer = null;

    if (activeAnchor === anchor && popoverEl && popoverEl.classList.contains('is-open')) {
      return;
    }

    clearTimeout(showTimer);
    activeAnchor = anchor;
    // 提前启动一次 6KB 索引预热，300ms 到点立即展示无白等
    loadPreviewIndex();
    showTimer = setTimeout(() => {
      showTimer = null;
      if (activeAnchor === anchor) {
        showPreviewFor(anchor, key);
      }
    }, SHOW_DELAY_MS);
  }, { passive: true });

  mainEl.addEventListener('pointerout', (e) => {
    if (!activeAnchor) return;
    const related = e.relatedTarget;
    if (related && activeAnchor.contains(related)) return;
    hidePreview(false);
  }, { passive: true });

  window.addEventListener('scroll', () => hidePreview(true), { passive: true });
  window.addEventListener('pointerdown', () => hidePreview(true), { passive: true });
  window.addEventListener('pageswap', () => hidePreview(true));
  window.hideLinkPreview = () => hidePreview(true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hidePreview(true);
  });
}

function initImageLoadIndicators() {
  if (typeof createProgressRing !== 'function') return;

  const observerMap = new WeakMap();
  const io = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          const cb = observerMap.get(entry.target);
          if (cb) cb(entry.isIntersecting);
        });
      }, { rootMargin: '220px 0px' })
    : null;

  function attachLoader(frame, img) {
    if (!frame || !img || frame.dataset.imgLoaderBound === '1') return;
    if (img.complete && img.naturalWidth > 0) return;
    frame.dataset.imgLoaderBound = '1';

    const ring = createProgressRing({ className: 'is-compact img-card-loader', showPercent: false });
    const ringEl = ring.el;
    frame.classList.add('is-img-loading');
    frame.appendChild(ringEl);

    let settled = false;
    let showTimer = null;

    function setActive(active) {
      if (settled) return;
      if (active) {
        ringEl.classList.add('is-ring-active');
        if (!showTimer && !ringEl.classList.contains('is-ring-visible')) {
          showTimer = setTimeout(() => {
            showTimer = null;
            if (!settled) ringEl.classList.add('is-ring-visible');
          }, 140);
        }
      } else {
        clearTimeout(showTimer);
        showTimer = null;
        ringEl.classList.remove('is-ring-active', 'is-ring-visible');
      }
    }

    function finish(ok) {
      if (settled) return;
      settled = true;
      clearTimeout(showTimer);
      showTimer = null;
      if (io) {
        io.unobserve(frame);
        observerMap.delete(frame);
      }

      const reveal = () => {
        frame.classList.remove('is-img-loading');
        if (ok) frame.classList.add('is-img-loaded');
        ringEl.classList.remove('is-ring-visible', 'is-ring-active');
        setTimeout(() => {
          if (ringEl.parentNode === frame) {
            ringEl.remove();
          }
        }, 260);
      };

      if (ok && typeof img.decode === 'function') {
        img.decode().then(reveal, reveal);
      } else {
        reveal();
      }
    }

    img.addEventListener('load', () => finish(true), { once: true });
    img.addEventListener('error', () => finish(false), { once: true });

    if (img.complete && img.naturalWidth > 0) {
      finish(true);
      return;
    }

    if (io) {
      observerMap.set(frame, setActive);
      io.observe(frame);
    } else {
      setActive(true);
    }
  }

  // 1. 摄影列表、相册详情与项目卡片（容器已有精确尺寸，零抖动）
  document.querySelectorAll('.photo .photo-cover-link, .photo-list .photo-item-card, .project-single-image .project-thumbnail').forEach((frame) => {
    const img = frame.querySelector('img');
    if (img) attachLoader(frame, img);
  });

  // 2. 日志、日常想法与项目详情正文大图（跳过轮播、社交小图标与已缓存图）
  document.querySelectorAll('.post img, .thought-content img, .project-content img').forEach((img) => {
    if (img.complete && img.naturalWidth > 0) return;
    if (img.closest('.image-slider, .sns, .home-pulse, .photo-lightbox, .title-handwriting, .prose-img-frame')) return;
    const attrW = Number(img.getAttribute('width')) || 0;
    if (attrW > 0 && attrW < 80) return;

    const mat = img.closest('.prose-img-mat');
    if (mat) {
      attachLoader(mat, img);
      return;
    }

    const targetNode = img.parentElement && img.parentElement.tagName === 'PICTURE' ? img.parentElement : img;
    if (!targetNode.parentNode) return;
    const frame = document.createElement('span');
    frame.className = 'prose-img-frame';
    targetNode.parentNode.insertBefore(frame, targetNode);
    frame.appendChild(targetNode);
    attachLoader(frame, img);
  });
}

function initHashAnchorScroll() {
  function resolveHashTarget() {
    const rawHash = window.location.hash;
    if (!rawHash || rawHash.length < 2) return null;
    let id = rawHash.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch (e) {
      // keep raw hash if malformed
    }
    return document.getElementById(id);
  }

  function jumpToTarget(target) {
    const cs = window.getComputedStyle(target);
    const marginTop = parseFloat(cs.scrollMarginTop) || 28;
    const targetY = Math.max(0, window.scrollY + target.getBoundingClientRect().top - marginTop);
    if (Math.abs(window.scrollY - targetY) < 2) return;
    const html = document.documentElement;
    const prev = html.style.scrollBehavior;
    html.style.scrollBehavior = 'auto';
    window.scrollTo(0, Math.round(targetY));
    html.style.scrollBehavior = prev;
  }

  let releaseCurrentLock = null;

  function lockToHashTarget() {
    if (typeof releaseCurrentLock === 'function') {
      releaseCurrentLock();
      releaseCurrentLock = null;
    }

    const target = resolveHashTarget();
    if (!target) return;

    let active = true;
    let rafId = 0;

    function syncPosition() {
      rafId = 0;
      if (!active) return;
      jumpToTarget(target);
    }

    function scheduleSync() {
      if (!active || rafId) return;
      rafId = requestAnimationFrame(syncPosition);
    }

    const scopeEl = document.getElementById('main-content') || document.body;
    const ro = typeof ResizeObserver === 'function'
      ? new ResizeObserver(scheduleSync)
      : null;
    if (ro && scopeEl) ro.observe(scopeEl);

    function onLoad() {
      scheduleSync();
    }

    function onUserInteract(e) {
      if (e.type === 'keydown') {
        const scrollKeys = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '];
        if (!scrollKeys.includes(e.key)) return;
      }
      release();
    }

    function release() {
      if (!active) return;
      active = false;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      clearTimeout(expireTimer);
      if (ro) ro.disconnect();
      window.removeEventListener('load', onLoad);
      window.removeEventListener('wheel', onUserInteract);
      window.removeEventListener('touchstart', onUserInteract);
      window.removeEventListener('pointerdown', onUserInteract);
      window.removeEventListener('keydown', onUserInteract);
      if (releaseCurrentLock === release) releaseCurrentLock = null;
    }

    releaseCurrentLock = release;
    window.addEventListener('load', onLoad, { once: true });
    window.addEventListener('wheel', onUserInteract, { passive: true });
    window.addEventListener('touchstart', onUserInteract, { passive: true });
    window.addEventListener('pointerdown', onUserInteract, { passive: true });
    window.addEventListener('keydown', onUserInteract);

    const expireTimer = setTimeout(release, 4500);

    // 首次精准对齐，并在屏显臻宋字体加载完成后再对齐一次
    jumpToTarget(target);
    requestAnimationFrame(scheduleSync);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(scheduleSync);
    }

    // 触发到达目标的微高亮（避免在未滚到位时提前播完）
    target.classList.remove('is-hash-target');
    void target.offsetWidth;
    target.classList.add('is-hash-target');
  }

  window.lockHashAnchorScroll = lockToHashTarget;
  window.releaseHashAnchorLock = () => {
    if (typeof releaseCurrentLock === 'function') {
      releaseCurrentLock();
      releaseCurrentLock = null;
    }
  };

  lockToHashTarget();
  window.addEventListener('hashchange', lockToHashTarget);
}

function initLatinBlockquotes() {
  const quotes = document.querySelectorAll('blockquote');
  if (!quotes.length) return;

  quotes.forEach((bq) => {
    const raw = (bq.textContent || '').replace(/https?:\/\/\S+/gi, '');
    const latin = (raw.match(/[A-Za-z]/g) || []).length;
    if (latin < 12) return;
    const cjk = (raw.match(/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
    if (cjk * 6 < latin) {
      bq.classList.add('is-latin');
      if (!bq.hasAttribute('lang')) {
        bq.setAttribute('lang', 'en');
      }
    }
  });
}

function initShadyToggles() {
  document.querySelectorAll('.shady').forEach((el) => {
    if (el.dataset.shadyInit === '1') return;
    el.dataset.shadyInit = '1';
    if (!el.hasAttribute('tabindex')) {
      el.setAttribute('tabindex', '0');
    }
    el.addEventListener('click', () => {
      el.classList.toggle('is-revealed');
    });
  });
}

function syncReadingProgressBar(needsBar) {
  let bar = document.querySelector('.reading-progress-bar');
  if (needsBar) {
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'reading-progress-bar';
      bar.setAttribute('aria-hidden', 'true');
      document.body.insertBefore(bar, document.body.firstChild);
    }
    const hasScrollTimeline = window.CSS
      && typeof window.CSS.supports === 'function'
      && window.CSS.supports('animation-timeline', 'scroll()');
    bar.style.width = hasScrollTimeline ? '' : '0%';
    registerScrollPercent();
  } else if (bar) {
    bar.remove();
  }
}

function initHandwritingTitles() {
  document.querySelectorAll('[data-handwriting]:not(.is-loaded)').forEach((el) => {
    const img = el.querySelector('img');
    if (!img) return;
    let done = false;
    function reveal(instant) {
      if (done) return;
      done = true;
      if (instant) {
        el.classList.add('is-loaded', 'is-instant');
        return;
      }
      const apply = () => requestAnimationFrame(() => el.classList.add('is-loaded'));
      if (typeof img.decode === 'function') {
        img.decode().then(apply, apply);
      } else {
        apply();
      }
    }
    if (img.complete && img.naturalWidth > 0) {
      reveal(true);
    } else {
      img.addEventListener('load', () => reveal(false), { once: true });
    }
  });
}

function reinitSpaPage(route) {
  destroyThoughtMonthSticky();

  if (typeof window.hideLinkPreview === 'function') {
    window.hideLinkPreview();
  }

  syncReadingProgressBar(route === 'post' || route === 'thought-detail' || route === 'photo-detail' || route === 'project-detail');
  initHandwritingTitles();
  initImageLoadIndicators();
  initLatinBlockquotes();
  initShadyToggles();

  if (typeof window.initAllSliders === 'function') {
    window.initAllSliders();
  }

  if (route === 'blog-list' && typeof window.registerPostHeaders === 'function' && document.getElementById('all-posts')) {
    window.registerPostHeaders();
  }

  if (route === 'post') {
    if (typeof window.initPostToc === 'function' && document.querySelector('.post-layout .post')) {
      window.initPostToc();
    }
    if (typeof window.fullScreenImages === 'function' && document.querySelector('.post')) {
      window.fullScreenImages('.post');
    }
    if (typeof window.initPostLikes === 'function') {
      window.initPostLikes();
    }
    if (typeof window.initTwikooComments === 'function') {
      window.initTwikooComments();
    }
  }

  if (route === 'thought-detail') {
    initThoughtMonthSticky();
    if (typeof window.fullScreenImages === 'function' && document.querySelector('.thought-content')) {
      window.fullScreenImages('.thought-content');
    }
    if (typeof window.initPostLikes === 'function') {
      window.initPostLikes();
    }
    if (typeof window.initTwikooComments === 'function') {
      window.initTwikooComments();
    }
  }

  if (route === 'photo-list') {
    initDynamicCardLighting();
    initPhotoHeroCarousel();
  }

  if (route === 'photo-detail') {
    initDynamicCardLighting();
    initLinkPreviews();
    if (typeof window.initPhotoSetPage === 'function') {
      window.initPhotoSetPage();
    }
    if (typeof window.initPostLikes === 'function') {
      window.initPostLikes();
    }
    if (typeof window.initTwikooComments === 'function') {
      window.initTwikooComments();
    }
  }

  if (route === 'project-list') {
    initDynamicCardLighting();
  }

  if (route === 'project-detail') {
    initLinkPreviews();
    if (typeof window.fullScreenImages === 'function' && document.querySelector('.project-content')) {
      window.fullScreenImages('.project-content');
    }
    if (typeof window.initPostLikes === 'function') {
      window.initPostLikes();
    }
    if (typeof window.initTwikooComments === 'function') {
      window.initTwikooComments();
    }
  }

  initHeadingAnchors();

  if (typeof window.syncBackToTop === 'function') {
    window.syncBackToTop();
  }
}

window.reinitSpaPage = reinitSpaPage;
window.reinitBlogPage = reinitSpaPage;

function initSite() {
  if (typeof window.initHomePostcard === 'function' && document.getElementById('photo')) {
    window.initHomePostcard();
  }

  registerScrollPercent();
  initBackToTop();
  initHoverPrefetch();
  initDynamicCardLighting();
  initImageLoadIndicators();
  initLatinBlockquotes();
  initHashAnchorScroll();
  initLinkPreviews();

  if (typeof registerPostHeaders === 'function' && document.getElementById('all-posts')) {
    registerPostHeaders();
  }

  if (typeof window.initPostToc === 'function' && document.querySelector('.post-layout .post')) {
    window.initPostToc();
  }

  initHeadingAnchors();

  if (typeof fullScreenImages === 'function') {
    if (document.querySelector('.post')) {
      fullScreenImages('.post');
    }
    if (document.querySelector('.project-content')) {
      fullScreenImages('.project-content');
    }
    if (document.querySelector('.thought-content')) {
      fullScreenImages('.thought-content');
    }
  }

  if (typeof window.initMoviesPage === 'function') {
    window.initMoviesPage();
  }

  initShadyToggles();
  initThoughtMonthSticky();
  initPhotoHeroCarousel();
}

let activeThoughtMonthDestroy = null;

function destroyThoughtMonthSticky() {
  if (typeof activeThoughtMonthDestroy === 'function') {
    activeThoughtMonthDestroy();
    activeThoughtMonthDestroy = null;
  }
}

window.destroyThoughtMonthSticky = destroyThoughtMonthSticky;

function initThoughtMonthSticky() {
  destroyThoughtMonthSticky();
  const groups = Array.from(document.querySelectorAll('.thought-month-group'));
  if (!groups.length) return;

  const items = [];
  for (let i = 0; i < groups.length; i += 1) {
    const sticky = groups[i].querySelector('.thought-month-sticky');
    if (sticky) items.push({ group: groups[i], sticky, stuck: false });
  }
  if (!items.length) return;

  let rafId = 0;
  const mq = window.matchMedia('(min-width: 761px)');

  const sync = () => {
    rafId = 0;
    const active = mq.matches;
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      let next = false;
      if (active) {
        const top = it.group.getBoundingClientRect().top;
        next = it.stuck ? (top <= 28) : (top < 22);
      }
      if (next !== it.stuck) {
        it.stuck = next;
        it.sticky.classList.toggle('is-stuck', next);
      }
    }
  };

  const schedule = () => {
    if (!rafId) rafId = requestAnimationFrame(sync);
  };

  sync();
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule, { passive: true });
  window.addEventListener('pageshow', schedule);

  activeThoughtMonthDestroy = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    window.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', schedule);
    window.removeEventListener('pageshow', schedule);
  };
}

let activePhotoHeroDestroy = null;

function destroyPhotoHeroCarousel() {
  if (typeof activePhotoHeroDestroy === 'function') {
    activePhotoHeroDestroy();
    activePhotoHeroDestroy = null;
  }
}

window.destroyPhotoHeroCarousel = destroyPhotoHeroCarousel;

function initPhotoHeroCarousel() {
  destroyPhotoHeroCarousel();
  const stages = Array.from(document.querySelectorAll('.photo-hero-media[data-hero-size]'));
  if (!stages.length) return;
  if (typeof prefersReducedMotion === 'function' && prefersReducedMotion()) return;

  const STEP_MS = 5000;
  const controllers = [];

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  stages.forEach((stage) => {
    if (stage.dataset.heroInit === '1') return;
    const total = Number(stage.dataset.heroSize) || 0;
    const setName = stage.dataset.heroSet || '';
    if (total <= 1 || !setName) return;

    const rawIndices = (stage.dataset.heroIndices || '')
      .split(',')
      .map((v) => Number(v.trim()))
      .filter((n) => Number.isFinite(n) && n >= 1 && n <= total);
    const pool = rawIndices.length > 1
      ? rawIndices
      : Array.from({ length: total }, (_, i) => i + 1);
    if (pool.length <= 1) return;

    stage.dataset.heroInit = '1';
    const baseUrl = stage.dataset.heroBaseurl || '';
    const basePic = stage.querySelector('.photo-hero-layer.is-base');
    const baseSource = basePic ? basePic.querySelector('source') : null;
    const baseImg = basePic ? basePic.querySelector('img') : null;
    const nextImg = stage.querySelector('.photo-hero-next');
    if (!baseImg || !nextImg) return;

    let currentIndex = pool[0];
    let deck = [];
    let fadeTimer = null;
    let isTransitioning = false;
    let token = 0;

    const ctrl = {
      stage,
      inViewport: true,
      cancel() {
        clearTimeout(fadeTimer);
        fadeTimer = null;
        token += 1;
        nextImg.classList.remove('is-fading');
        isTransitioning = false;
      },
      advance() {
        if (isTransitioning || document.hidden || !ctrl.inViewport) return false;
        isTransitioning = true;
        const myToken = ++token;
        if (!deck.length) {
          deck = shuffle(pool.filter((n) => n !== currentIndex));
        }
        const nextIdx = deck.pop();
        const prefix = `${baseUrl}/assets/photos/${setName}/${setName}-${nextIdx}`;
        const urls = { webp: `${prefix}.webp`, jpg: `${prefix}.jpg` };

        const probe = new Image();
        let triedFallback = false;
        const finishLoad = (src) => {
          const applyFade = () => {
            if (myToken !== token) return;
            nextImg.classList.remove('is-fading');
            nextImg.src = src;
            void nextImg.offsetWidth;
            nextImg.classList.add('is-fading');

            fadeTimer = setTimeout(() => {
              if (myToken !== token) return;
              if (baseSource) baseSource.srcset = urls.webp;
              baseImg.src = urls.jpg;
              currentIndex = nextIdx;
              requestAnimationFrame(() => {
                nextImg.classList.remove('is-fading');
                isTransitioning = false;
              });
            }, 920);
          };
          if (typeof probe.decode === 'function') {
            probe.decode().catch(() => {}).then(applyFade);
          } else {
            applyFade();
          }
        };

        probe.onload = () => finishLoad(probe.currentSrc || probe.src);
        probe.onerror = () => {
          if (!triedFallback) {
            triedFallback = true;
            probe.src = urls.jpg;
          } else if (myToken === token) {
            isTransitioning = false;
          }
        };
        probe.src = urls.webp;
        return true;
      }
    };

    deck = shuffle(pool.filter((n) => n !== currentIndex));
    controllers.push(ctrl);
  });

  if (!controllers.length) return;

  let turn = 0;
  let tickTimer = null;

  function anyVisible() {
    return controllers.some((c) => c.inViewport);
  }

  function scheduleTick() {
    clearTimeout(tickTimer);
    tickTimer = null;
    if (document.hidden || !anyVisible()) return;
    tickTimer = setTimeout(runTick, STEP_MS);
  }

  function runTick() {
    tickTimer = null;
    if (document.hidden || !anyVisible()) return;

    const count = controllers.length;
    for (let i = 0; i < count; i += 1) {
      const idx = (turn + i) % count;
      if (controllers[idx].inViewport) {
        controllers[idx].advance();
        turn = (idx + 1) % count;
        break;
      }
    }
    scheduleTick();
  }

  let io = null;
  if (typeof IntersectionObserver === 'function') {
    io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const ctrl = controllers.find((c) => c.stage === entry.target);
        if (ctrl) ctrl.inViewport = Boolean(entry.isIntersecting);
      });
      if (anyVisible() && !document.hidden && !tickTimer) {
        scheduleTick();
      } else if (!anyVisible()) {
        clearTimeout(tickTimer);
        tickTimer = null;
      }
    }, { threshold: 0.1 });
    controllers.forEach((c) => io.observe(c.stage));
  }

  function onVisibilityChange() {
    if (document.hidden) {
      clearTimeout(tickTimer);
      tickTimer = null;
      controllers.forEach((c) => c.cancel());
    } else if (anyVisible()) {
      scheduleTick();
    }
  }

  document.addEventListener('visibilitychange', onVisibilityChange);

  activePhotoHeroDestroy = () => {
    clearTimeout(tickTimer);
    tickTimer = null;
    controllers.forEach((c) => c.cancel());
    if (io) {
      io.disconnect();
      io = null;
    }
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };

  scheduleTick();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSite);
} else {
  initSite();
}
