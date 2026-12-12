(function() {
  'use strict';

  const STORAGE_KEY = 'theme';
  const LIGHT_BG = '#f3f3f3';
  const DARK_BG = '#191817';
  let transitionTimer = null;

  function getSystemTheme() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }

  function getSavedTheme() {
    try {
      const v = localStorage.getItem(STORAGE_KEY);
      return v === 'dark' || v === 'light' ? v : null;
    } catch (e) {
      return null;
    }
  }

  function saveTheme(theme) {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch (e) {
      // ignore storage errors
    }
  }

  function clearSavedTheme() {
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
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.content = theme === 'dark' ? DARK_BG : LIGHT_BG;
    }

    syncButton(document.getElementById('theme-toggle'), theme);
    syncGiscusTheme(theme);
  }

  function initThemeToggle() {
    const btn = document.getElementById('theme-toggle');
    const systemTheme = getSystemTheme();
    const saved = getSavedTheme();

    // 若历史保存的主题已经与当前系统一致，自动释放锁定恢复跟随系统
    if (saved && saved === systemTheme) {
      clearSavedTheme();
    }

    const current = getCurrentTheme();
    syncButton(btn, current);

    if (btn) {
      btn.addEventListener('click', () => {
        const next = getCurrentTheme() === 'dark' ? 'light' : 'dark';
        if (next === getSystemTheme()) {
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
        const stored = getSavedTheme();
        if (stored === null) {
          applyTheme(nextSystem, true);
        } else if (stored === nextSystem) {
          // 系统已追上手动覆盖的主题，自动释放锁定以便下次日出/日落继续跟随
          clearSavedTheme();
          syncButton(btn, getCurrentTheme());
        }
      };
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', onSystemChange);
      } else if (typeof mql.addListener === 'function') {
        mql.addListener(onSystemChange);
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initThemeToggle);
  } else {
    initThemeToggle();
  }
})();
