(function() {
  'use strict';

  function isApplePlatform() {
    const ua = navigator.userAgent || '';
    const platform = navigator.platform || '';
    return /Mac|iPhone|iPad|iPod/i.test(platform) || /Mac OS X|iPhone|iPad/i.test(ua);
  }

  function isEditableTarget(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return Boolean(el.isContentEditable);
  }

  function hasOtherOpenModal() {
    return Boolean(document.querySelector('dialog[open]:not(.site-search-dialog)'));
  }

  function initSearchLazyLoader() {
    const triggerBtn = document.getElementById('search-toggle');
    if (!triggerBtn) return;

    const searchSrc = triggerBtn.dataset.searchSrc || '/assets/js/site-search.js';
    const searchCss = triggerBtn.dataset.searchCss || '/assets/css/search.css';
    const shortcutText = isApplePlatform() ? '⌘K' : 'Ctrl+K';

    triggerBtn.setAttribute('aria-label', `全站搜索 (${shortcutText})`);
    triggerBtn.title = `全站搜索 (${shortcutText})`;

    document.querySelectorAll('[data-search-shortcut]').forEach((el) => {
      el.textContent = shortcutText;
    });

    let cssPromise = null;
    let loadPromise = null;

    function loadSearchCss() {
      if (cssPromise) return cssPromise;
      if (document.querySelector('link[data-search-css]')) {
        cssPromise = Promise.resolve(true);
        return cssPromise;
      }

      cssPromise = new Promise((resolve) => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = searchCss;
        link.setAttribute('data-search-css', '1');
        link.onload = () => resolve(true);
        link.onerror = () => {
          cssPromise = null;
          resolve(false);
        };
        document.head.appendChild(link);
      });
      return cssPromise;
    }

    function loadSearchScript() {
      if (window.__siteSearchReady) return Promise.resolve(true);
      if (loadPromise) return loadPromise;

      loadPromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = searchSrc;
        s.async = true;
        s.onload = () => resolve(true);
        s.onerror = () => {
          loadPromise = null;
          reject(new Error('Failed to load site-search.js'));
        };
        document.head.appendChild(s);
      });
      return loadPromise;
    }

    function openLazy() {
      if (window.__siteSearchReady && window.SiteSearch && typeof window.SiteSearch.open === 'function') {
        loadSearchCss().then(() => {
          window.SiteSearch.open();
        });
        return;
      }
      Promise.all([loadSearchCss(), loadSearchScript()])
        .then(() => {
          if (window.__siteSearchReady && window.SiteSearch && typeof window.SiteSearch.open === 'function') {
            window.SiteSearch.open();
          }
        })
        .catch(() => {});
    }

    function wanderLazy(scope, btn) {
      loadSearchCss();
      if (window.__siteSearchReady && window.SiteSearch && typeof window.SiteSearch.wander === 'function') {
        window.SiteSearch.wander(scope, btn);
        return;
      }
      loadSearchScript()
        .then(() => {
          if (window.__siteSearchReady && window.SiteSearch && typeof window.SiteSearch.wander === 'function') {
            window.SiteSearch.wander(scope, btn);
          }
        })
        .catch(() => {});
    }

    // 桌面鼠标移到搜索图标时提前静默预热样式与脚本，点下去瞬间零延迟弹出
    triggerBtn.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse' && !window.__siteSearchReady) {
        loadSearchCss();
        loadSearchScript().catch(() => {});
      }
    }, { passive: true });

    triggerBtn.addEventListener('click', () => {
      if (window.__siteSearchReady) return;
      openLazy();
    });

    document.querySelectorAll('[data-open-search]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (window.__siteSearchReady) return;
        openLazy();
      });
    });

    document.querySelectorAll('[data-wander-random]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (window.__siteSearchReady) return;
        const scope = btn.dataset.wanderRandom || 'all';
        wanderLazy(scope, btn);
      });
    });

    document.addEventListener('keydown', (e) => {
      if (window.__siteSearchReady) return;
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        if (hasOtherOpenModal()) return;
        e.preventDefault();
        openLazy();
        return;
      }
      if (
        e.key === '/' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !isEditableTarget(e.target) &&
        !hasOtherOpenModal()
      ) {
        e.preventDefault();
        openLazy();
      }
    });

    if (!window.SiteSearch) {
      window.SiteSearch = {
        open: openLazy,
        wander: wanderLazy
      };
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSearchLazyLoader, { once: true });
  } else {
    initSearchLazyLoader();
  }
})();
