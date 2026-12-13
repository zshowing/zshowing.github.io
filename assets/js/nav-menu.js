(function() {
  'use strict';

  let active = false;

  function toggleMenu() {
    active = !active;
    const menuBtn = document.getElementById('menu-button');
    const navlist = document.querySelector('.nav-list');

    if (navlist) {
      navlist.classList.toggle('active', active);
    }
    if (menuBtn) {
      menuBtn.classList.toggle('is-open', active);
      menuBtn.setAttribute('aria-expanded', String(active));
    }
  }

  window.toggleMenu = toggleMenu;
})();
