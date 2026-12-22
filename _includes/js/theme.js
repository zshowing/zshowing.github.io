(function() {
  'use strict';

  const STORAGE_KEY = 'theme';
  const LIGHT_BG = '#f3f3f3';
  const DARK_BG = '#191817';
  let transitionTimer = null;
  let memoryOverride = null;
  let lastSystemTheme = null;

  function getSystemTheme() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }

  function readStoredTheme() {
    try {
      const v = localStorage.getItem(STORAGE_KEY);
      return v === 'dark' || v === 'light' ? v : null;
    } catch (e) {
      return null;
    }
  }

  function getSavedTheme() {
    const stored = readStoredTheme();
    if (stored !== null) {
      memoryOverride = stored;
      return stored;
    }
    return memoryOverride;
  }

  function saveTheme(theme) {
    memoryOverride = theme;
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch (e) {
      // ignore storage errors; keep memoryOverride for current session
    }
  }

  function clearSavedTheme() {
    memoryOverride = null;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      // ignore storage errors
    }
  }

  function getCurrentTheme() {
    return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  }

  function syncGiscusTheme(theme) {
    const iframe = document.querySelector('iframe.giscus-frame');
    if (!iframe || !iframe.contentWindow) return;
    try {
      iframe.contentWindow.postMessage(
        { giscus: { setConfig: { theme: theme === 'dark' ? 'noborder_dark' : 'light' } } },
        'https://giscus.app'
      );
    } catch (e) {
      // ignore cross-origin issues
    }
  }

  function syncButton(btn, theme) {
    if (!btn) return;
    const isDark = theme === 'dark';
    const isFollowingSystem = getSavedTheme() === null;
    const action = isDark ? '切换到日间模式' : '切换到深夜模式';
    const hint = isFollowingSystem ? '当前跟随系统' : '切回并恢复跟随系统';
    const label = `${action}（${hint}）`;
    btn.setAttribute('aria-pressed', String(isDark));
    btn.setAttribute('aria-label', label);
    btn.title = label;
  }

  function applyTheme(theme, animate) {
    const root = document.documentElement;
    if (animate && !(typeof prefersReducedMotion === 'function' && prefersReducedMotion())) {
      clearTimeout(transitionTimer);
      root.classList.add('theme-transition');
      transitionTimer = setTimeout(() => {
        root.classList.remove('theme-transition');
      }, 280);
    }

    root.dataset.theme = theme;
    const csMeta = document.querySelector('meta[name="color-scheme"]');
    if (csMeta) {
      csMeta.content = theme;
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.content = theme === 'dark' ? DARK_BG : LIGHT_BG;
    }

    // 强制 WebKit 立即刷新根节点自定义属性与 color-scheme 样式缓存
    void root.offsetHeight;

    syncButton(document.getElementById('theme-toggle'), theme);
    syncGiscusTheme(theme);
  }

  function resolveThemeFromState() {
    const override = getSavedTheme();
    return override || getSystemTheme();
  }

  function initThemeToggle() {
    const btn = document.getElementById('theme-toggle');
    if (btn && btn.dataset.themeBound === '1') return;
    if (btn) btn.dataset.themeBound = '1';

    lastSystemTheme = getSystemTheme();
    memoryOverride = readStoredTheme();

    // 若历史保存的主题已经与当前系统一致，自动释放锁定恢复跟随系统
    if (memoryOverride && memoryOverride === lastSystemTheme) {
      clearSavedTheme();
    }

    const current = getCurrentTheme();
    syncButton(btn, current);

    if (btn) {
      btn.addEventListener('click', () => {
        const next = getCurrentTheme() === 'dark' ? 'light' : 'dark';
        const sys = getSystemTheme();
        lastSystemTheme = sys;
        if (next === sys) {
          clearSavedTheme();
        } else {
          saveTheme(next);
        }
        applyTheme(next, true);
      });
    }

    if (window.matchMedia) {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      const onSystemChange = (e) => {
        const nextSystem = e.matches ? 'dark' : 'light';
        // 过滤 WebKit/Safari 在 color-scheme 或窗口重算时偶发的同值伪触发
        if (nextSystem === lastSystemTheme) return;
        lastSystemTheme = nextSystem;
        if (getSavedTheme() === null) {
          applyTheme(nextSystem, true);
        } else {
          syncButton(document.getElementById('theme-toggle'), getCurrentTheme());
        }
      };
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', onSystemChange);
      } else if (typeof mql.addListener === 'function') {
        mql.addListener(onSystemChange);
      }
    }

    window.addEventListener('storage', (e) => {
      if (e.key !== STORAGE_KEY) return;
      memoryOverride = readStoredTheme();
      const target = resolveThemeFromState();
      if (target !== getCurrentTheme()) {
        applyTheme(target, false);
      } else {
        syncButton(document.getElementById('theme-toggle'), target);
      }
    });

    window.addEventListener('pageshow', (e) => {
      if (!e.persisted) return;
      memoryOverride = readStoredTheme();
      lastSystemTheme = getSystemTheme();
      const target = resolveThemeFromState();
      if (target !== getCurrentTheme()) {
        applyTheme(target, false);
      } else {
        syncButton(document.getElementById('theme-toggle'), target);
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initThemeToggle, { once: true });
  } else {
    initThemeToggle();
  }
})();
