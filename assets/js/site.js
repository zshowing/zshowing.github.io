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

function initSite() {
  if (typeof window.initHomePostcard === 'function' && document.getElementById('photo')) {
    window.initHomePostcard();
  }

  registerScrollPercent();
  initBackToTop();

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
