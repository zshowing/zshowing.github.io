(function() {
  'use strict';

  let active = false;

  function toggleMenu() {
    active = !active;
    const menuBtn = document.getElementById('menu-button');
    const icon = menuBtn ? menuBtn.querySelector('i') : null;
    const navlist = document.querySelector('.nav-list');

    if (icon) {
      icon.className = active ? 'fa-solid fa-xmark' : 'fa-solid fa-bars';
    }
    if (navlist) {
      navlist.classList.toggle('active', active);
    }
    if (menuBtn) {
      menuBtn.setAttribute('aria-expanded', String(active));
    }
  }

  window.toggleMenu = toggleMenu;
})();
