(function() {
  'use strict';

  const MANUAL_FADE_DURATION = 580;
  const PRELOAD_DELAY_MS = 2500;

  let firstTime = true;
  let changeTimeout = null;
  let fadeTimeout = null;
  let preloadTimeout = null;
  let loadToken = 0;
  let isPaused = false;
  let playlist = [];
  let currentPos = 0;
  let currentNaturalW = CONFIG.IMAGE_RATIO_W;
  let currentNaturalH = CONFIG.IMAGE_RATIO_H;
  const preloadedSrcs = new Set();

  function buildPlaylist(length) {
    const order = Array.from({ length }, (_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = order[i];
      order[i] = order[j];
      order[j] = tmp;
    }
    return order;
  }

  function wrapPos(pos, length) {
    if (length <= 0) return 0;
    return ((pos % length) + length) % length;
  }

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

  function getPhotoData() {
    const data = window.HOME_PHOTOS || { images: [], metas: {} };
    return {
      images: data.images || [],
      metas: data.metas || {}
    };
  }

  function toWebpSrc(imageName) {
    return '/assets/pics/' + imageName.replace(/\.(jpe?g|png)$/i, '.webp');
  }

  function toOrigSrc(imageName) {
    return '/assets/pics/' + imageName;
  }

  function preloadAt(pos) {
    const { images } = getPhotoData();
    if (!images.length || !playlist.length) return;
    const idx = playlist[wrapPos(pos, playlist.length)];
    const src = toWebpSrc(images[idx]);
    if (preloadedSrcs.has(src)) return;
    preloadedSrcs.add(src);
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
  }

  function schedulePreload(nextPos, extraPos, isInitial) {
    clearTimeout(preloadTimeout);
    if (document.hidden || playlist.length <= 1) return;
    const delay = isInitial ? PRELOAD_DELAY_MS : 600;
    preloadTimeout = setTimeout(() => {
      if (document.hidden) return;
      preloadAt(nextPos);
      if (typeof extraPos === 'number') {
        preloadAt(extraPos);
      }
    }, delay);
  }

  function scheduleNext() {
    clearTimeout(changeTimeout);
    if (isPaused || document.hidden || playlist.length <= 1) return;
    changeTimeout = setTimeout(() => {
      showPosition(currentPos + 1, { manual: false });
    }, CONFIG.CHANGE_INTERVAL);
  }

  function showPosition(pos, options) {
    const manual = Boolean(options && options.manual);
    const dir = options && options.dir ? options.dir : 1;
    clearTimeout(changeTimeout);
    clearTimeout(fadeTimeout);
    clearTimeout(preloadTimeout);

    const photoEl = document.getElementById('photo');
    if (!photoEl) return;

    const { images, metas } = getPhotoData();
    if (!images.length) return;

    if (playlist.length !== images.length) {
      playlist = buildPlaylist(images.length);
    }

    currentPos = wrapPos(pos, playlist.length);
    const imageName = images[playlist[currentPos]];
    const webpSrc = toWebpSrc(imageName);
    const origSrc = toOrigSrc(imageName);
    let activeSrc = webpSrc;
    let triedFallback = false;
    const [location, meta] = metas[imageName] || ['', ''];

    const captionEl = document.getElementById('postcard-caption');
    const locationEl = document.getElementById('location');
    const metasEl = document.getElementById('metas');

    const token = ++loadToken;
    const isInitialLoad = firstTime;
    photoEl.classList.toggle('is-manual-switch', manual);

    if (isInitialLoad) {
      updatePhotoHeight(photoEl);
      photoEl.style.opacity = '0';
      if (captionEl) captionEl.classList.add('is-fading');
    }

    function updateInfo() {
      if (locationEl) locationEl.textContent = location;
      if (metasEl) metasEl.textContent = meta;
      photoEl.alt = location ? (meta ? `${location} · ${meta}` : location) : '明信片照片';
    }

    const preloader = new Image();
    preloader.decoding = 'async';
    if (isInitialLoad) {
      try {
        preloader.fetchPriority = 'high';
      } catch (e) {
        // ignore unsupported browsers
      }
    }

    preloader.onload = function() {
      if (token !== loadToken) return;
      preloadedSrcs.add(activeSrc);

      currentNaturalW = preloader.naturalWidth || CONFIG.IMAGE_RATIO_W;
      currentNaturalH = preloader.naturalHeight || CONFIG.IMAGE_RATIO_H;

      const applySwap = () => {
        if (token !== loadToken) return;
        photoEl.src = activeSrc;
        updateInfo();
        updatePhotoHeight(photoEl);
        hideLoader();
        requestAnimationFrame(() => {
          if (token !== loadToken) return;
          photoEl.style.opacity = '1';
          if (captionEl) captionEl.classList.remove('is-fading');
        });
        const wasFirst = firstTime;
        firstTime = false;
        scheduleNext();
        if (playlist.length > 1) {
          // 首屏显示完延迟再只预加载下 1 张，不与首屏抢带宽；手动往回翻时再顺手预加载前一张
          schedulePreload(currentPos + (dir < 0 ? -1 : 1), (!wasFirst && manual) ? currentPos + (dir < 0 ? 1 : -1) : undefined, wasFirst);
        }
      };

      const alreadyHidden = manual && photoEl.style.opacity === '0';
      if (isInitialLoad || prefersReducedMotion() || alreadyHidden) {
        applySwap();
      } else {
        const waitMs = manual ? MANUAL_FADE_DURATION : CONFIG.FADE_DURATION;
        photoEl.style.opacity = '0';
        if (captionEl) captionEl.classList.add('is-fading');
        fadeTimeout = setTimeout(applySwap, waitMs);
      }
    };

    preloader.onerror = function() {
      if (token !== loadToken) return;
      if (!triedFallback && activeSrc !== origSrc) {
        triedFallback = true;
        activeSrc = origSrc;
        preloader.src = origSrc;
        return;
      }
      console.error('Failed to load image:', activeSrc);
      hideLoader();
      photoEl.style.opacity = '1';
      if (captionEl) captionEl.classList.remove('is-fading');
      scheduleNext();
    };

    preloader.src = activeSrc;
  }

  function bindProximityFade(controlsEl) {
    const containerEl = document.getElementById('image-container');
    if (!containerEl || !controlsEl) return;

    const MIN_INSIDE_OPACITY = 0.18;
    let rafId = 0;
    let lastX = 0;
    let lastY = 0;

    function updateProximity() {
      rafId = 0;
      const containerRect = containerEl.getBoundingClientRect();
      const ctrlRect = controlsEl.getBoundingClientRect();
      if (!containerRect.width || !ctrlRect.width) return;

      const dx = Math.max(ctrlRect.left - lastX, 0, lastX - ctrlRect.right);
      const dy = Math.max(ctrlRect.top - lastY, 0, lastY - ctrlRect.bottom);
      const dist = Math.hypot(dx, dy);

      const maxDx = Math.max(ctrlRect.left - containerRect.left, containerRect.right - ctrlRect.right, 0);
      const maxDy = Math.max(containerRect.bottom - ctrlRect.bottom, ctrlRect.top - containerRect.top, 0);
      const maxDist = Math.hypot(maxDx, maxDy) || 1;

      const ratio = Math.max(0, Math.min(1, 1 - dist / maxDist));
      const opacity = MIN_INSIDE_OPACITY + (1 - MIN_INSIDE_OPACITY) * ratio;

      controlsEl.classList.add('is-tracking');
      controlsEl.style.setProperty('--ctrl-proximity', opacity.toFixed(3));
    }

    containerEl.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      lastX = e.clientX;
      lastY = e.clientY;
      if (!rafId) {
        rafId = requestAnimationFrame(updateProximity);
      }
    }, { passive: true });

    containerEl.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'mouse') return;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      controlsEl.classList.remove('is-tracking');
      controlsEl.style.setProperty('--ctrl-proximity', '0');
    });
  }

  function bindControls() {
    const controlsEl = document.getElementById('postcard-controls');
    const prevBtn = document.getElementById('postcard-prev');
    const nextBtn = document.getElementById('postcard-next');
    const toggleBtn = document.getElementById('postcard-toggle');
    if (!controlsEl) return;

    const { images } = getPhotoData();
    if (images.length <= 1) {
      controlsEl.hidden = true;
      return;
    }

    bindProximityFade(controlsEl);

    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        showPosition(currentPos - 1, { manual: true, dir: -1 });
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        showPosition(currentPos + 1, { manual: true, dir: 1 });
      });
    }

    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        isPaused = !isPaused;
        toggleBtn.setAttribute('aria-pressed', String(isPaused));
        const label = isPaused ? '继续自动切换' : '暂停自动切换';
        toggleBtn.setAttribute('aria-label', label);
        toggleBtn.title = label;
        controlsEl.classList.toggle('is-paused', isPaused);

        if (isPaused) {
          clearTimeout(changeTimeout);
        } else {
          scheduleNext();
        }
      });
    }
  }

  function initHomePostcard() {
    const photoEl = document.getElementById('photo');
    if (!photoEl) return;

    const { images } = getPhotoData();
    playlist = buildPlaylist(images.length);
    currentPos = 0;

    bindControls();
    showPosition(0, { manual: false });

    window.addEventListener('resize', throttle(() => {
      updatePhotoHeight(photoEl);
    }, 150), { passive: true });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        clearTimeout(changeTimeout);
        clearTimeout(preloadTimeout);
      } else {
        scheduleNext();
      }
    });
  }

  window.initHomePostcard = initHomePostcard;
})();
