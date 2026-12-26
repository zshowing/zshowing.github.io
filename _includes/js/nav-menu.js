(function() {
  'use strict';

  let active = false;
  let openScrollY = 0;
  let closingTimer = null;

  function getEls() {
    return {
      header: document.getElementById('site-header') || document.querySelector('.nav-container'),
      menuBtn: document.getElementById('menu-button'),
      crumbBtn: document.getElementById('nav-current-crumb'),
      navlist: document.getElementById('nav-list') || document.querySelector('.nav-list'),
      scrim: document.getElementById('nav-scrim')
    };
  }

  function updateScrimTop(header, scrim) {
    if (!header || !scrim) return;
    const rect = header.getBoundingClientRect();
    const topPx = Math.max(0, Math.round(rect.bottom) - 4);
    scrim.style.setProperty('--nav-scrim-top', `${topPx}px`);
  }

  function setMenuState(next, options) {
    const opts = options || {};
    const nextState = Boolean(next);
    const { header, menuBtn, crumbBtn, navlist, scrim } = getEls();
    const wasActive = active;
    active = nextState;

    clearTimeout(closingTimer);
    closingTimer = null;

    if (active) {
      openScrollY = window.scrollY;
      updateScrimTop(header, scrim);
      if (header) {
        header.classList.remove('is-menu-closing');
        header.classList.add('is-menu-open');
      }
    } else if (header) {
      header.classList.remove('is-menu-open');
      if (wasActive) {
        header.classList.add('is-menu-closing');
        closingTimer = setTimeout(() => {
          header.classList.remove('is-menu-closing');
          closingTimer = null;
        }, 280);
      } else {
        header.classList.remove('is-menu-closing');
      }
    }

    if (navlist) {
      navlist.classList.toggle('active', active);
    }
    if (scrim) {
      scrim.classList.toggle('is-open', active);
    }
    if (menuBtn) {
      menuBtn.classList.toggle('is-open', active);
      menuBtn.setAttribute('aria-expanded', String(active));
    }
    if (crumbBtn) {
      crumbBtn.setAttribute('aria-expanded', String(active));
    }

    if (!active && wasActive && opts.restoreFocus && menuBtn) {
      menuBtn.focus();
    }
  }

  function toggleMenu() {
    setMenuState(!active);
  }

  function closeMenu(options) {
    if (!active) {
      // 防御性清理：确保 DOM 状态与内部状态始终一致
      const { header, menuBtn, crumbBtn, navlist, scrim } = getEls();
      if (navlist) navlist.classList.remove('active');
      if (scrim) scrim.classList.remove('is-open');
      if (header) header.classList.remove('is-menu-open', 'is-menu-closing');
      if (menuBtn) {
        menuBtn.classList.remove('is-open');
        menuBtn.setAttribute('aria-expanded', 'false');
      }
      if (crumbBtn) crumbBtn.setAttribute('aria-expanded', 'false');
      return;
    }
    setMenuState(false, options);
  }

  function bindNavMenu() {
    const { header, menuBtn, crumbBtn, navlist, scrim } = getEls();

    if (menuBtn && menuBtn.dataset.navBound !== '1') {
      menuBtn.dataset.navBound = '1';
      menuBtn.addEventListener('click', toggleMenu);
    }

    if (crumbBtn && crumbBtn.dataset.navBound !== '1') {
      crumbBtn.dataset.navBound = '1';
      crumbBtn.addEventListener('click', toggleMenu);
    }

    if (scrim && scrim.dataset.navBound !== '1') {
      scrim.dataset.navBound = '1';
      scrim.addEventListener('click', () => closeMenu({ restoreFocus: false }));
    }

    if (navlist && navlist.dataset.navBound !== '1') {
      navlist.dataset.navBound = '1';
      navlist.addEventListener('click', (e) => {
        if (!active) return;
        const target = e.target.closest('a.nav-link, [data-open-search]');
        if (target) {
          closeMenu({ restoreFocus: false });
        }
      });
    }

    if (header && header.dataset.outsideBound !== '1') {
      header.dataset.outsideBound = '1';
      document.addEventListener('click', (e) => {
        if (!active) return;
        const currentHeader = document.getElementById('site-header') || document.querySelector('.nav-container');
        if (currentHeader && !currentHeader.contains(e.target)) {
          closeMenu({ restoreFocus: false });
        }
      });
    }
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && active) {
      e.preventDefault();
      closeMenu({ restoreFocus: true });
    }
  });

  window.addEventListener('scroll', () => {
    if (!active) return;
    if (Math.abs(window.scrollY - openScrollY) > 80) {
      closeMenu({ restoreFocus: false });
    }
  }, { passive: true });

  if (window.matchMedia) {
    const mq = window.matchMedia('(min-width: 701px)');
    const onViewportChange = (e) => {
      if (e.matches && active) closeMenu({ restoreFocus: false });
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onViewportChange);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindNavMenu, { once: true });
  } else {
    bindNavMenu();
  }

  window.toggleMenu = toggleMenu;
  window.closeMenu = closeMenu;
})();
