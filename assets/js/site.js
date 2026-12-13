function registerScrollPercent() {
  const readingProgressBar = document.querySelector('.reading-progress-bar');
  const contentWrapper = document.querySelector('.content-wrapper');
  if (!readingProgressBar || !contentWrapper) return;

  const handleScroll = throttle(() => {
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
          window.history.replaceState(null, '', encodedHash);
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
  const HOVER_DELAY_MS = 140;
  const EXCLUDED_PATH = /^\/(assets\/|feed\.|search\.json|sitemap\.xml|robots\.txt)/i;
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
    document.querySelectorAll('.photo .photo-cover-link, .photo-list .photo-item-card, .project-single-image')
  );
  if (!cards.length) return;
  if (typeof prefersReducedMotion === 'function' && prefersReducedMotion()) return;
  if (window.matchMedia && !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

  cards.forEach((card) => {
    const maxTilt = card.classList.contains('photo-item-card') ? 1.1 : 1.6;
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

function initSite() {
  if (typeof window.initHomePostcard === 'function' && document.getElementById('photo')) {
    window.initHomePostcard();
  }

  registerScrollPercent();
  initBackToTop();
  initHoverPrefetch();
  initDynamicCardLighting();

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

  const menuBtn = document.getElementById('menu-button');
  if (menuBtn && typeof window.toggleMenu === 'function') {
    menuBtn.addEventListener('click', window.toggleMenu);
  }

  if (typeof window.initMoviesPage === 'function') {
    window.initMoviesPage();
  }

  document.querySelectorAll('.shady').forEach((el) => {
    if (!el.hasAttribute('tabindex')) {
      el.setAttribute('tabindex', '0');
    }
    el.addEventListener('click', () => {
      el.classList.toggle('is-revealed');
    });
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSite);
} else {
  initSite();
}
