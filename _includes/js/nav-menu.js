(function() {
  'use strict';

  let active = false;

  function setMenuState(next) {
    active = Boolean(next);
    const menuBtn = document.getElementById('menu-button');
    const navlist = document.getElementById('nav-list') || document.querySelector('.nav-list');

    if (navlist) {
      navlist.classList.toggle('active', active);
    }
    if (menuBtn) {
      menuBtn.classList.toggle('is-open', active);
      menuBtn.setAttribute('aria-expanded', String(active));
    }
  }

  function toggleMenu() {
    setMenuState(!active);
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && active) {
      setMenuState(false);
    }
  });

  if (window.matchMedia) {
    const mq = window.matchMedia('(min-width: 701px)');
    const onViewportChange = (e) => {
      if (e.matches && active) setMenuState(false);
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onViewportChange);
    }
  }

  window.toggleMenu = toggleMenu;
})();
