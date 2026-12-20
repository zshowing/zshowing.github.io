(function() {
  'use strict';

  const AUTO_CROSSFADE_MS = 900;
  const MANUAL_CROSSFADE_MS = 480;
  const INITIAL_FADE_MS = 550;
  const CAPTION_SWAP_MS = 220;
  const PRELOAD_DELAY_MS = 2500;

  let firstTime = true;
  let changeTimeout = null;
  let settleTimeout = null;
  let captionTimeout = null;
  let preloadTimeout = null;
  let loadToken = 0;
  let activeAbortController = null;
  let loaderDelayTimer = null;
  let loaderRing = null;
  const layerBlobRevokers = [null, null];
  let isPaused = false;
  let playlist = [];
  let currentPos = 0;
  let activeLayerIdx = 0;
  let currentNaturalW = CONFIG.IMAGE_RATIO_W;
  let currentNaturalH = CONFIG.IMAGE_RATIO_H;
  const preloadedSrcs = new Set();

  function buildPlaylist(images) {
    const order = Array.from({ length: images.length }, (_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = order[i];
      order[i] = order[j];
      order[j] = tmp;
    }

    // 优先使用 <head> 内联脚本已并行预加载好的首张随机图，确保 100% 命中 preload 缓存
    const preferred = window.__INITIAL_POSTCARD__;
    if (preferred) {
      const prefIdx = images.indexOf(preferred);
      if (prefIdx !== -1) {
        const pos = order.indexOf(prefIdx);
        if (pos > 0) {
          order[pos] = order[0];
          order[0] = prefIdx;
        }
      }
      window.__INITIAL_POSTCARD__ = null;
    }
    return order;
  }

  function wrapPos(pos, length) {
    if (length <= 0) return 0;
    return ((pos % length) + length) % length;
  }

  function getPostcardLoader() {
    if (loaderRing) return loaderRing;
    const el = document.getElementById('postcard-loader');
    if (!el || typeof bindProgressRing !== 'function') return null;
    loaderRing = bindProgressRing(el, { showPercent: true });
    return loaderRing;
  }

  function showLoader(immediate) {
    clearTimeout(loaderDelayTimer);
    const ring = getPostcardLoader();
    if (!ring || !ring.el) return;
    ring.reset();
    if (immediate) {
      ring.el.classList.add('is-ring-active', 'is-visible');
    } else {
      loaderDelayTimer = setTimeout(() => {
        ring.el.classList.add('is-ring-active', 'is-visible');
      }, 180);
    }
  }

  function hideLoader() {
    clearTimeout(loaderDelayTimer);
    const ring = getPostcardLoader();
    if (!ring || !ring.el) return;
    ring.el.classList.remove('is-visible', 'is-ring-active');
    ring.reset();
  }

  function revokeLayerBlob(idx) {
    if (typeof layerBlobRevokers[idx] === 'function') {
      layerBlobRevokers[idx]();
      layerBlobRevokers[idx] = null;
    }
  }

  function getLayers() {
    const primary = document.getElementById('photo');
    const secondary = document.getElementById('photo-next');
    if (!primary) return [];
    return secondary ? [primary, secondary] : [primary];
  }

  function updateStageHeight() {
    const stage = document.getElementById('postcard-stage') || document.querySelector('.postcard-stage');
    const container = document.getElementById('postcard-photo');
    if (!stage) return;
    const width = stage.clientWidth || (container ? container.clientWidth : 0);
    if (!width || !currentNaturalW) return;
    const height = calculateImageHeight(width, currentNaturalW, currentNaturalH);
    stage.style.height = Math.ceil(height) + 'px';
    stage.classList.add('is-crossfade-ready');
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
    if (document.hidden || !document.getElementById('image-container') || playlist.length <= 1) return;
    const delay = isInitial ? PRELOAD_DELAY_MS : 600;
    preloadTimeout = setTimeout(() => {
      if (document.hidden || !document.getElementById('image-container')) return;
      preloadAt(nextPos);
      if (typeof extraPos === 'number') {
        preloadAt(extraPos);
      }
    }, delay);
  }

  function scheduleNext() {
    clearTimeout(changeTimeout);
    if (isPaused || document.hidden || !document.getElementById('image-container') || playlist.length <= 1) return;
    changeTimeout = setTimeout(() => {
      if (isPaused || document.hidden || !document.getElementById('image-container')) return;
      showPosition(currentPos + 1, { manual: false });
    }, CONFIG.CHANGE_INTERVAL);
  }

  function clearFadeClasses(layer) {
    layer.classList.remove('is-fading-initial', 'is-fading-auto', 'is-fading-manual');
  }

  function updateCaption(captionEl, locationEl, metasEl, location, meta, immediate) {
    clearTimeout(captionTimeout);
    if (!captionEl) {
      if (locationEl) locationEl.textContent = location;
      if (metasEl) metasEl.textContent = meta;
      return;
    }

    if (immediate || prefersReducedMotion()) {
      if (locationEl) locationEl.textContent = location;
      if (metasEl) metasEl.textContent = meta;
      captionEl.classList.remove('is-fading');
      return;
    }

    captionEl.classList.add('is-fading');
    captionTimeout = setTimeout(() => {
      if (locationEl) locationEl.textContent = location;
      if (metasEl) metasEl.textContent = meta;
      requestAnimationFrame(() => {
        captionEl.classList.remove('is-fading');
      });
    }, CAPTION_SWAP_MS);
  }

  function showPosition(pos, options) {
    const manual = Boolean(options && options.manual);
    const dir = options && options.dir ? options.dir : 1;
    clearTimeout(changeTimeout);
    clearTimeout(preloadTimeout);

    const layers = getLayers();
    if (!layers.length) return;

    const { images, metas } = getPhotoData();
    if (!images.length) return;

    if (playlist.length !== images.length) {
      playlist = buildPlaylist(images);
    }

    currentPos = wrapPos(pos, playlist.length);
    const imageName = images[playlist[currentPos]];
    const webpSrc = toWebpSrc(imageName);
    const origSrc = toOrigSrc(imageName);
    let activeSrc = webpSrc;
    let triedFallback = false;
    const [location, meta] = metas[imageName] || ['', ''];
    const altText = location ? (meta ? `${location} · ${meta}` : location) : '明信片照片';

    const captionEl = document.getElementById('postcard-caption');
    const locationEl = document.getElementById('location');
    const metasEl = document.getElementById('metas');

    const token = ++loadToken;
    const isInitialLoad = firstTime;

    if (activeAbortController) {
      activeAbortController.abort();
      activeAbortController = null;
    }
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    activeAbortController = controller;

    if (isInitialLoad) {
      updateStageHeight();
      layers[0].style.opacity = '0';
      if (layers[1]) {
        layers[1].style.opacity = '0';
        layers[1].style.zIndex = '0';
      }
      if (captionEl) captionEl.classList.add('is-fading');
      showLoader(true);
    } else if (manual && !preloadedSrcs.has(webpSrc)) {
      showLoader(false);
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

    let pendingBlobUrl = null;
    let pendingRevoke = null;

    function releasePendingBlob() {
      if (typeof pendingRevoke === 'function') {
        pendingRevoke();
        pendingRevoke = null;
        pendingBlobUrl = null;
      }
    }

    function commitSwap() {
      if (token !== loadToken) {
        releasePendingBlob();
        return;
      }
      preloadedSrcs.add(activeSrc);

      const displaySrc = pendingBlobUrl || activeSrc;
      const swapRevoke = pendingRevoke;
      pendingBlobUrl = null;
      pendingRevoke = null;

      currentNaturalW = preloader.naturalWidth || CONFIG.IMAGE_RATIO_W;
      currentNaturalH = preloader.naturalHeight || CONFIG.IMAGE_RATIO_H;

      const reduced = prefersReducedMotion();
      const wasFirst = firstTime;
      firstTime = false;
      hideLoader();

      // 首次加载或单层降级：在当前层平滑淡入
      if (wasFirst || layers.length < 2) {
        const baseLayer = layers[0];
        clearFadeClasses(baseLayer);
        revokeLayerBlob(0);
        layerBlobRevokers[0] = swapRevoke;
        baseLayer.src = displaySrc;
        baseLayer.alt = altText;
        baseLayer.setAttribute('aria-hidden', 'false');
        baseLayer.style.zIndex = '1';
        updateStageHeight();

        if (reduced) {
          baseLayer.style.opacity = '1';
        } else {
          baseLayer.classList.add('is-fading-initial');
          void baseLayer.offsetWidth;
          baseLayer.style.opacity = '1';
        }

        updateCaption(captionEl, locationEl, metasEl, location, meta, true);
        scheduleNext();
        if (playlist.length > 1) {
          schedulePreload(currentPos + 1, undefined, true);
        }
        return;
      }

      // 双层 A/B 交叉溶解：底层保持旧图不透明，新图叠在顶层从 0 -> 1 溶解，全程绝不露白底
      clearTimeout(settleTimeout);
      const prevIdx = activeLayerIdx;
      const nextIdx = prevIdx === 0 ? 1 : 0;
      const prevLayer = layers[prevIdx];
      const nextLayer = layers[nextIdx];

      // 锁定旧图为不透明底层（防止快速连点时半透明态残留）
      clearFadeClasses(prevLayer);
      prevLayer.style.zIndex = '1';
      prevLayer.style.opacity = '1';
      prevLayer.setAttribute('aria-hidden', 'true');

      // 准备新图置于顶层且完全透明
      clearFadeClasses(nextLayer);
      revokeLayerBlob(nextIdx);
      layerBlobRevokers[nextIdx] = swapRevoke;
      nextLayer.style.zIndex = '2';
      nextLayer.style.opacity = '0';
      nextLayer.src = displaySrc;
      nextLayer.alt = altText;
      nextLayer.setAttribute('aria-hidden', 'false');

      // 立刻切换逻辑激活层，保证极速连点也无缝衔接
      activeLayerIdx = nextIdx;
      updateStageHeight();

      if (reduced) {
        nextLayer.style.opacity = '1';
        nextLayer.style.zIndex = '1';
        prevLayer.style.opacity = '0';
        prevLayer.style.zIndex = '0';
        revokeLayerBlob(prevIdx);
        updateCaption(captionEl, locationEl, metasEl, location, meta, true);
      } else {
        const fadeClass = manual ? 'is-fading-manual' : 'is-fading-auto';
        const durationMs = manual ? MANUAL_CROSSFADE_MS : AUTO_CROSSFADE_MS;

        // 强制浏览器提交初始 opacity: 0，再开启 GPU 合成层交叉溶解
        void nextLayer.offsetWidth;
        nextLayer.classList.add(fadeClass);
        nextLayer.style.opacity = '1';

        updateCaption(captionEl, locationEl, metasEl, location, meta, false);

        settleTimeout = setTimeout(() => {
          if (activeLayerIdx !== nextIdx) return;
          clearFadeClasses(nextLayer);
          nextLayer.style.zIndex = '1';
          prevLayer.style.opacity = '0';
          prevLayer.style.zIndex = '0';
          revokeLayerBlob(prevIdx);
        }, durationMs + 40);
      }

      scheduleNext();
      if (playlist.length > 1) {
        schedulePreload(
          currentPos + (dir < 0 ? -1 : 1),
          manual ? currentPos + (dir < 0 ? 1 : -1) : undefined,
          false
        );
      }
    }

    preloader.onload = function() {
      if (token !== loadToken) {
        releasePendingBlob();
        return;
      }
      // 提前完成图片解码，避免溶解第一帧掉帧
      if (typeof preloader.decode === 'function') {
        preloader.decode().then(commitSwap, commitSwap);
      } else {
        commitSwap();
      }
    };

    preloader.onerror = function() {
      if (token !== loadToken) {
        releasePendingBlob();
        return;
      }
      releasePendingBlob();
      if (!triedFallback && activeSrc !== origSrc) {
        triedFallback = true;
        activeSrc = origSrc;
        preloader.src = origSrc;
        return;
      }
      console.error('Failed to load image:', activeSrc);
      hideLoader();
      layers[activeLayerIdx].style.opacity = '1';
      if (captionEl) captionEl.classList.remove('is-fading');
      scheduleNext();
    };

    const ring = getPostcardLoader();
    const shouldStream = (isInitialLoad || manual) && typeof fetchImageWithProgress === 'function';
    if (shouldStream) {
      fetchImageWithProgress(activeSrc, {
        signal: controller ? controller.signal : undefined,
        onProgress(ratio) {
          if (token !== loadToken || !ring) return;
          ring.setProgress(ratio);
        }
      })
        .then((res) => {
          if (token !== loadToken) {
            if (res && typeof res.revoke === 'function') res.revoke();
            return;
          }
          if (res && res.blobUrl) {
            pendingBlobUrl = res.blobUrl;
            pendingRevoke = res.revoke;
            preloader.src = res.blobUrl;
          } else {
            preloader.src = activeSrc;
          }
        })
        .catch((err) => {
          if (err && err.name === 'AbortError') return;
          if (token !== loadToken) return;
          preloader.src = activeSrc;
        });
    } else {
      preloader.src = activeSrc;
    }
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

  let initialized = false;

  function initHomePostcard() {
    if (initialized) return;
    const photoEl = document.getElementById('photo');
    if (!photoEl) return;
    initialized = true;

    const { images } = getPhotoData();
    playlist = buildPlaylist(images);
    currentPos = 0;

    bindControls();
    showPosition(0, { manual: false });

    window.addEventListener('resize', throttle(() => {
      updateStageHeight();
    }, 150), { passive: true });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden || !document.getElementById('image-container')) {
        clearTimeout(changeTimeout);
        clearTimeout(preloadTimeout);
      } else {
        scheduleNext();
      }
    });
  }

  function suspendHomePostcard() {
    clearTimeout(changeTimeout);
    clearTimeout(preloadTimeout);
  }

  function resumeHomePostcard() {
    if (!initialized || !document.getElementById('image-container')) return;
    updateStageHeight();
    if (!isPaused && !document.hidden) {
      scheduleNext();
    }
  }

  window.initHomePostcard = initHomePostcard;
  window.suspendHomePostcard = suspendHomePostcard;
  window.resumeHomePostcard = resumeHomePostcard;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initHomePostcard, { once: true });
  } else {
    initHomePostcard();
  }
})();
