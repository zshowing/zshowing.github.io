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

function initSite() {
  if (typeof window.initHomePostcard === 'function' && document.getElementById('photo')) {
    window.initHomePostcard();
  }

  registerScrollPercent();

  if (typeof registerPostHeaders === 'function' && document.getElementById('all-posts')) {
    registerPostHeaders();
  }

  if (typeof window.initPostToc === 'function' && document.querySelector('.post-layout .post')) {
    window.initPostToc();
  }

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
