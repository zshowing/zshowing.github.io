(function() {
  'use strict';

  let firstTime = true;
  let changeTimeout = null;
  let fadeTimeout = null;
  let lastIndex = -1;
  let currentNaturalW = CONFIG.IMAGE_RATIO_W;
  let currentNaturalH = CONFIG.IMAGE_RATIO_H;

  function hideLoader() {
    const loader = document.querySelector('#postcard-photo .loader');
    if (loader) {
      loader.style.display = 'none';
    }
  }

  function updatePhotoHeight(photoEl) {
    const container = document.getElementById('postcard-photo');
    const width = photoEl.clientWidth || (container ? container.clientWidth : 0);
    if (!width || !currentNaturalW) return;
    const height = calculateImageHeight(width, currentNaturalW, currentNaturalH);
    photoEl.style.height = Math.ceil(height) + 'px';
  }

  function pickNextIndex(length) {
    if (length <= 1) return 0;
    let idx = Math.floor(Math.random() * length);
    if (idx === lastIndex) {
      idx = (idx + 1 + Math.floor(Math.random() * (length - 1))) % length;
    }
    lastIndex = idx;
    return idx;
  }

  function scheduleNext() {
    clearTimeout(changeTimeout);
    if (document.hidden) return;
    changeTimeout = setTimeout(change, CONFIG.CHANGE_INTERVAL);
  }

  function change() {
    clearTimeout(changeTimeout);
    clearTimeout(fadeTimeout);

    const photoEl = document.getElementById('photo');
    if (!photoEl) return;

    const data = window.HOME_PHOTOS || { images: [], metas: {} };
    const images = data.images || [];
    const metas = data.metas || {};
    if (images.length === 0) return;

    const nextIndex = pickNextIndex(images.length);
    const imageName = images[nextIndex];
    const src = '/assets/pics/' + imageName;
    const [location, meta] = metas[imageName] || ['', ''];

    const locationEl = document.getElementById('location');
    const metasEl = document.getElementById('metas');

    function updateInfo() {
      if (locationEl) locationEl.textContent = location;
      if (metasEl) metasEl.textContent = meta;
    }

    if (firstTime) {
      updatePhotoHeight(photoEl);
      photoEl.style.opacity = '0';
    }

    const preloader = new Image();
    preloader.onload = function() {
      currentNaturalW = preloader.naturalWidth || CONFIG.IMAGE_RATIO_W;
      currentNaturalH = preloader.naturalHeight || CONFIG.IMAGE_RATIO_H;

      const applySwap = () => {
        photoEl.src = src;
        updateInfo();
        updatePhotoHeight(photoEl);
        hideLoader();
        requestAnimationFrame(() => {
          photoEl.style.opacity = '1';
        });
        firstTime = false;
        scheduleNext();
      };

      if (firstTime || prefersReducedMotion()) {
        applySwap();
      } else {
        photoEl.style.opacity = '0';
        fadeTimeout = setTimeout(applySwap, CONFIG.FADE_DURATION);
      }
    };

    preloader.onerror = function() {
      console.error('Failed to load image:', src);
      hideLoader();
      scheduleNext();
    };

    preloader.src = src;
  }

  function initHomePostcard() {
    const photoEl = document.getElementById('photo');
    if (!photoEl) return;

    change();

    window.addEventListener('resize', throttle(() => {
      updatePhotoHeight(photoEl);
    }, 150), { passive: true });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        clearTimeout(changeTimeout);
      } else {
        scheduleNext();
      }
    });
  }

  window.initHomePostcard = initHomePostcard;
})();
