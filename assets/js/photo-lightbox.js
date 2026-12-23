(function() {
  'use strict';

  const PREV_SVG = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M15 18l-6-6 6-6"/></svg>';
  const NEXT_SVG = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M9 18l6-6-6-6"/></svg>';
  const CLOSE_SVG = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M18 6L6 18M6 6l12 12"/></svg>';

  let activeLightboxDestroy = null;
  let activeSwitchTransition = null;

  function prefersReducedMotionLocal() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function syncLightboxThemeColor(active) {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) return;
    if (active) {
      meta.content = '#0c0c0c';
    } else {
      const dark = document.documentElement.dataset.theme === 'dark';
      meta.content = dark ? '#191817' : '#f3f3f3';
    }
  }

  function destroyPhotoSetPage() {
    if (activeSwitchTransition) {
      try { activeSwitchTransition.skipTransition(); } catch (e) {}
      activeSwitchTransition = null;
    }
    document.documentElement.classList.remove('vt-sheet-switch');
    if (typeof activeLightboxDestroy === 'function') {
      activeLightboxDestroy();
      activeLightboxDestroy = null;
    }
  }

  function initPhotoLightbox() {
    if (typeof activeLightboxDestroy === 'function') {
      activeLightboxDestroy();
      activeLightboxDestroy = null;
    }
    const photos = Array.from(document.querySelectorAll('.photo-list .photo-item img'));
    if (!photos.length) return;

    const dialog = document.createElement('dialog');
    dialog.className = 'photo-lightbox';
    dialog.setAttribute('aria-label', '相册大图浏览');
    dialog.setAttribute('closedby', 'any');

    dialog.innerHTML =
      '<div class="photo-lightbox-bar">' +
        '<div class="photo-lightbox-meta">' +
          '<span class="photo-lightbox-counter" aria-live="polite"></span>' +
          '<span class="photo-lightbox-status" aria-live="polite"></span>' +
        '</div>' +
        '<button type="button" class="photo-lightbox-close" aria-label="关闭大图 (Esc)">' + CLOSE_SVG + '</button>' +
      '</div>' +
      '<div class="photo-lightbox-stage">' +
        '<button type="button" class="photo-lightbox-nav photo-lightbox-prev" aria-label="上一张 (←)">' + PREV_SVG + '</button>' +
        '<div class="photo-lightbox-frame">' +
          '<img class="photo-lightbox-img" alt="">' +
        '</div>' +
        '<button type="button" class="photo-lightbox-nav photo-lightbox-next" aria-label="下一张 (→)">' + NEXT_SVG + '</button>' +
      '</div>' +
      '<div class="photo-lightbox-hint" aria-hidden="true">← / → 切换 · Esc 关闭</div>';

    document.body.appendChild(dialog);

    const counterEl = dialog.querySelector('.photo-lightbox-counter');
    const statusEl = dialog.querySelector('.photo-lightbox-status');
    const closeBtn = dialog.querySelector('.photo-lightbox-close');
    const prevBtn = dialog.querySelector('.photo-lightbox-prev');
    const nextBtn = dialog.querySelector('.photo-lightbox-next');
    const stageEl = dialog.querySelector('.photo-lightbox-stage');
    const frameEl = dialog.querySelector('.photo-lightbox-frame');
    const imgEl = dialog.querySelector('.photo-lightbox-img');
    const spinnerRing = typeof createProgressRing === 'function'
      ? createProgressRing({ className: 'photo-lightbox-spinner', showPercent: true })
      : null;
    const spinnerEl = spinnerRing ? spinnerRing.el : document.createElement('span');
    if (!spinnerRing) {
      spinnerEl.className = 'photo-lightbox-spinner';
      spinnerEl.setAttribute('aria-hidden', 'true');
    }
    frameEl.insertBefore(spinnerEl, imgEl);

    if (photos.length <= 1) {
      prevBtn.hidden = true;
      nextBtn.hidden = true;
    }

    let currentIndex = 0;
    let loadToken = 0;
    let activeAbort = null;
    let activeBlobRevoke = null;
    let activeZoomAnim = null;
    let activeSlideAnim = null;
    let activeGhostEl = null;
    let isClosing = false;
    const preloaded = new Set();
    const loadedFull = new Set();

    function clearGhost() {
      if (activeGhostEl && activeGhostEl.parentNode) {
        activeGhostEl.remove();
      }
      activeGhostEl = null;
    }

    function cancelZoomAnim() {
      if (activeZoomAnim) {
        try { activeZoomAnim.cancel(); } catch (e) {}
        activeZoomAnim = null;
      }
      if (activeSlideAnim) {
        try { activeSlideAnim.cancel(); } catch (e) {}
        activeSlideAnim = null;
      }
      clearGhost();
      imgEl.style.transform = '';
      imgEl.style.opacity = '';
    }

    function spawnOutgoingGhost(dir) {
      clearGhost();
      if (!dir || prefersReducedMotionLocal() || typeof imgEl.animate !== 'function') return;
      const curSrc = imgEl.currentSrc || imgEl.src;
      if (!curSrc || !imgEl.complete || imgEl.naturalWidth <= 0) return;
      const fRect = frameEl.getBoundingClientRect();
      const iRect = imgEl.getBoundingClientRect();
      if (!iRect.width || !iRect.height) return;

      const ghost = document.createElement('img');
      ghost.className = 'photo-lightbox-ghost';
      ghost.src = curSrc;
      ghost.alt = '';
      ghost.setAttribute('aria-hidden', 'true');
      ghost.style.left = `${(iRect.left - fRect.left).toFixed(1)}px`;
      ghost.style.top = `${(iRect.top - fRect.top).toFixed(1)}px`;
      ghost.style.width = `${iRect.width.toFixed(1)}px`;
      ghost.style.height = `${iRect.height.toFixed(1)}px`;
      frameEl.appendChild(ghost);
      activeGhostEl = ghost;

      const shiftOut = -dir * 42;
      const anim = ghost.animate(
        [
          { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 },
          { transform: `translate3d(${shiftOut}px, 0, 0) scale(0.975)`, opacity: 0 }
        ],
        { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
      );
      const removeGhost = () => {
        if (ghost.parentNode) ghost.remove();
        if (activeGhostEl === ghost) activeGhostEl = null;
      };
      anim.onfinish = removeGhost;
      anim.oncancel = removeGhost;
    }

    function animateIncomingSlide(dir) {
      if (!dir || prefersReducedMotionLocal() || typeof imgEl.animate !== 'function') return;
      if (activeSlideAnim) {
        try { activeSlideAnim.cancel(); } catch (e) {}
        activeSlideAnim = null;
      }
      const shiftIn = dir * 48;
      activeSlideAnim = imgEl.animate(
        [
          { transform: `translate3d(${shiftIn}px, 0, 0) scale(0.985)`, opacity: 0 },
          { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 }
        ],
        { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
      activeSlideAnim.onfinish = () => {
        activeSlideAnim = null;
      };
    }

    function computeFittedImageRect(sourceEl, sourceRect) {
      const frameRect = frameEl.getBoundingClientRect();
      if (!frameRect.width || !frameRect.height) return null;
      const ratio = (sourceEl && sourceEl.naturalWidth && sourceEl.naturalHeight)
        ? (sourceEl.naturalWidth / sourceEl.naturalHeight)
        : (sourceRect && sourceRect.height ? sourceRect.width / sourceRect.height : 1.5);
      let targetW = frameRect.width;
      let targetH = targetW / ratio;
      if (targetH > frameRect.height) {
        targetH = frameRect.height;
        targetW = targetH * ratio;
      }
      return {
        left: frameRect.left + (frameRect.width - targetW) / 2,
        top: frameRect.top + (frameRect.height - targetH) / 2,
        width: targetW,
        height: targetH
      };
    }

    function isRectVisible(rect) {
      if (!rect || rect.width <= 0 || rect.height <= 0) return false;
      const vh = window.innerHeight || document.documentElement.clientHeight || 900;
      const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
      return rect.bottom > 0 && rect.top < vh && rect.right > 0 && rect.left < vw;
    }

    function releaseActiveBlob() {
      if (typeof activeBlobRevoke === 'function') {
        activeBlobRevoke();
        activeBlobRevoke = null;
      }
    }

    function showSpinner() {
      if (spinnerRing) spinnerRing.reset();
      spinnerEl.classList.add('is-ring-active', 'is-visible');
    }

    function hideSpinner() {
      spinnerEl.classList.remove('is-visible', 'is-ring-active');
      if (spinnerRing) spinnerRing.reset();
    }

    function getPreviewSrc(el) {
      return el.currentSrc || el.src || '';
    }

    function getFullSrc(el) {
      return el.dataset.fullSrc || el.currentSrc || el.src || '';
    }

    function setStatus(text) {
      if (!statusEl) return;
      statusEl.textContent = text;
      statusEl.classList.toggle('is-visible', Boolean(text));
    }

    function preloadIndex(idx) {
      const target = ((idx % photos.length) + photos.length) % photos.length;
      const src = getFullSrc(photos[target]);
      if (!src || preloaded.has(src)) return;
      preloaded.add(src);
      const loader = new Image();
      loader.onload = () => loadedFull.add(src);
      loader.src = src;
    }

    function show(index, direction) {
      const total = photos.length;
      const dir = typeof direction === 'number' ? direction : 0;
      const nextIndex = ((index % total) + total) % total;
      if (dir !== 0 && nextIndex === currentIndex && total <= 1) return;

      if (dir !== 0 && dialog.open) {
        spawnOutgoingGhost(dir);
      }
      currentIndex = nextIndex;

      const source = photos[currentIndex];
      const previewSrc = getPreviewSrc(source);
      const fullSrc = getFullSrc(source);
      const alt = source.alt || `第 ${currentIndex + 1} 张照片`;

      counterEl.textContent = `${currentIndex + 1} / ${total}`;
      imgEl.alt = alt;

      const token = ++loadToken;
      if (activeAbort) {
        activeAbort.abort();
        activeAbort = null;
      }
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      activeAbort = controller;

      const hasPreview = Boolean(previewSrc && previewSrc !== fullSrc && source.complete && source.naturalWidth > 0);
      const alreadyFull = loadedFull.has(fullSrc) || previewSrc === fullSrc;

      function applyImage(src, revokeFn) {
        const prevRevoke = activeBlobRevoke;
        activeBlobRevoke = revokeFn || null;
        imgEl.src = src;
        if (prevRevoke && prevRevoke !== activeBlobRevoke) {
          prevRevoke();
        }
      }

      function loadViaImageElement(onDone, onFail) {
        const loader = new Image();
        loader.onload = () => {
          loadedFull.add(fullSrc);
          if (token !== loadToken) return;
          onDone(fullSrc, null);
        };
        loader.onerror = () => {
          if (token !== loadToken) return;
          onFail();
        };
        loader.src = fullSrc;
        if (loader.complete && loader.naturalWidth > 0) {
          loadedFull.add(fullSrc);
          if (token === loadToken) onDone(fullSrc, null);
        }
      }

      function loadFullAsset(onProgress, onDone, onFail) {
        if (typeof fetchImageWithProgress === 'function') {
          fetchImageWithProgress(fullSrc, {
            signal: controller ? controller.signal : undefined,
            onProgress(ratio) {
              if (token !== loadToken) return;
              onProgress(ratio);
            }
          })
            .then((res) => {
              if (token !== loadToken) {
                if (res && typeof res.revoke === 'function') res.revoke();
                return;
              }
              if (res && res.blobUrl) {
                loadedFull.add(fullSrc);
                onDone(res.blobUrl, res.revoke);
              } else {
                loadViaImageElement(onDone, onFail);
              }
            })
            .catch((err) => {
              if (err && err.name === 'AbortError') return;
              if (token !== loadToken) return;
              loadViaImageElement(onDone, onFail);
            });
        } else {
          loadViaImageElement(onDone, onFail);
        }
      }

      if (alreadyFull) {
        hideSpinner();
        setStatus('');
        applyImage(fullSrc, null);
        imgEl.classList.remove('is-loading');
        if (dir !== 0) animateIncomingSlide(dir);
      } else if (hasPreview) {
        // 先 0ms 瞬时呈现已缓存的 WebP 预览，同时流式升级高清原图并实时回报百分比
        hideSpinner();
        applyImage(previewSrc, null);
        imgEl.classList.remove('is-loading');
        if (dir !== 0) animateIncomingSlide(dir);
        setStatus('正在加载原图…');

        loadFullAsset(
          (ratio) => {
            const pct = Math.round(ratio * 100);
            if (pct > 0 && pct < 100) {
              setStatus(`正在加载原图 ${pct}%`);
            }
          },
          (src, revokeFn) => {
            applyImage(src, revokeFn);
            setStatus('');
          },
          () => {
            setStatus('');
          }
        );
      } else {
        setStatus('');
        imgEl.classList.add('is-loading');
        showSpinner();

        loadFullAsset(
          (ratio) => {
            if (spinnerRing) spinnerRing.setProgress(ratio);
          },
          (src, revokeFn) => {
            applyImage(src, revokeFn);
            hideSpinner();
            requestAnimationFrame(() => {
              imgEl.classList.remove('is-loading');
              if (dir !== 0) animateIncomingSlide(dir);
            });
          },
          () => {
            applyImage(previewSrc || fullSrc, null);
            hideSpinner();
            imgEl.classList.remove('is-loading');
            if (dir !== 0) animateIncomingSlide(dir);
          }
        );
      }

      if (total > 1) {
        preloadIndex(currentIndex + 1);
        preloadIndex(currentIndex - 1);
      }
    }

    function openAt(index) {
      cancelZoomAnim();
      isClosing = false;
      dialog.classList.remove('is-closing');

      const source = photos[index];
      const sourceCard = source ? source.closest('.photo-item-card') : null;
      if (sourceCard) {
        sourceCard.classList.remove('is-light-tracking');
        sourceCard.style.removeProperty('--rx');
        sourceCard.style.removeProperty('--ry');
      }
      const sourceRect = source ? source.getBoundingClientRect() : null;

      show(index, 0);
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) {
          dialog.showModal();
        }
      } else {
        dialog.setAttribute('open', '');
      }
      document.documentElement.classList.remove('lightbox-closing');
      document.documentElement.classList.add('lightbox-open');
      syncLightboxThemeColor(true);

      if (!prefersReducedMotionLocal() && typeof imgEl.animate === 'function' && isRectVisible(sourceRect)) {
        const targetRect = computeFittedImageRect(source, sourceRect);
        if (targetRect && targetRect.width > 0) {
          const dx = (sourceRect.left + sourceRect.width / 2) - (targetRect.left + targetRect.width / 2);
          const dy = (sourceRect.top + sourceRect.height / 2) - (targetRect.top + targetRect.height / 2);
          const scale = Math.max(0.08, Math.min(1, sourceRect.width / targetRect.width));
          activeZoomAnim = imgEl.animate(
            [
              { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${scale.toFixed(4)})` },
              { transform: 'translate3d(0, 0, 0) scale(1)' }
            ],
            {
              duration: 340,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)'
            }
          );
          activeZoomAnim.onfinish = () => {
            activeZoomAnim = null;
          };
        }
      }
    }

    function finishNativeClose() {
      isClosing = false;
      dialog.classList.remove('is-closing');
      cancelZoomAnim();
      if (dialog.open && typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
        handleCloseCleanup();
      }
    }

    function closeLightbox() {
      if (isClosing) {
        finishNativeClose();
        return;
      }
      if (!dialog.open || prefersReducedMotionLocal() || typeof imgEl.animate !== 'function') {
        finishNativeClose();
        return;
      }

      isClosing = true;
      cancelZoomAnim();
      dialog.classList.add('is-closing');
      document.documentElement.classList.add('lightbox-closing');
      syncLightboxThemeColor(false);

      const thumb = photos[currentIndex];
      const thumbRect = thumb ? thumb.getBoundingClientRect() : null;
      const imgRect = imgEl.getBoundingClientRect();

      let keyframes;
      let duration = 260;
      let easing = 'cubic-bezier(0.32, 0.72, 0, 1)';

      if (isRectVisible(thumbRect) && imgRect.width > 0 && imgRect.height > 0) {
        const dx = (thumbRect.left + thumbRect.width / 2) - (imgRect.left + imgRect.width / 2);
        const dy = (thumbRect.top + thumbRect.height / 2) - (imgRect.top + imgRect.height / 2);
        const scale = Math.max(0.08, Math.min(1, thumbRect.width / imgRect.width));
        keyframes = [
          { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 },
          { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${scale.toFixed(4)})`, opacity: 0.92 }
        ];
      } else {
        duration = 210;
        easing = 'ease-out';
        keyframes = [
          { transform: 'scale(1)', opacity: 1 },
          { transform: 'scale(0.92)', opacity: 0 }
        ];
      }

      activeZoomAnim = imgEl.animate(keyframes, { duration, easing, fill: 'forwards' });
      activeZoomAnim.onfinish = () => {
        if (isClosing) finishNativeClose();
      };
      activeZoomAnim.oncancel = () => {
        if (isClosing) finishNativeClose();
      };
    }

    function handleCloseCleanup() {
      isClosing = false;
      dialog.classList.remove('is-closing');
      cancelZoomAnim();
      loadToken += 1;
      if (activeAbort) {
        activeAbort.abort();
        activeAbort = null;
      }
      hideSpinner();
      setStatus('');
      releaseActiveBlob();
      document.documentElement.classList.remove('lightbox-open', 'lightbox-closing');
      syncLightboxThemeColor(false);
      const targetThumb = photos[currentIndex];
      if (targetThumb) {
        targetThumb.scrollIntoView({ block: 'nearest', behavior: 'auto' });
        targetThumb.focus({ preventScroll: true });
      }
    }

    photos.forEach((photo, idx) => {
      photo.classList.add('is-lightbox-trigger');
      photo.tabIndex = 0;
      photo.setAttribute('role', 'button');
      photo.setAttribute('aria-label', `查看大图：${photo.alt || `第 ${idx + 1} 张`}`);

      photo.addEventListener('click', () => openAt(idx));
      photo.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openAt(idx);
        }
      });
    });

    closeBtn.addEventListener('click', closeLightbox);
    prevBtn.addEventListener('click', () => show(currentIndex - 1, -1));
    nextBtn.addEventListener('click', () => show(currentIndex + 1, 1));

    // 点击图片及按钮以外的暗色区域关闭灯箱
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog || e.target === stageEl || e.target === frameEl) {
        closeLightbox();
      }
    });

    dialog.addEventListener('cancel', (e) => {
      if (isClosing || prefersReducedMotionLocal()) return;
      e.preventDefault();
      closeLightbox();
    });

    dialog.addEventListener('close', handleCloseCleanup);

    dialog.addEventListener('keydown', (e) => {
      if (!dialog.open) return;
      if (e.key === 'ArrowLeft' || e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        show(currentIndex - 1, -1);
      } else if (e.key === 'ArrowRight' || e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        show(currentIndex + 1, 1);
      } else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        show(currentIndex + 1, 1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        show(0, -1);
      } else if (e.key === 'End') {
        e.preventDefault();
        show(photos.length - 1, 1);
      }
    });

    // 移动端左右滑动切图
    let touchStartX = 0;
    let touchStartY = 0;
    let trackingTouch = false;

    stageEl.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) {
        trackingTouch = false;
        return;
      }
      trackingTouch = true;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    }, { passive: true });

    stageEl.addEventListener('touchend', (e) => {
      if (!trackingTouch || e.changedTouches.length !== 1) return;
      trackingTouch = false;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        if (dx < 0) {
          show(currentIndex + 1, 1);
        } else {
          show(currentIndex - 1, -1);
        }
      }
    }, { passive: true });

    activeLightboxDestroy = () => {
      isClosing = false;
      cancelZoomAnim();
      loadToken += 1;
      if (activeAbort) {
        activeAbort.abort();
        activeAbort = null;
      }
      releaseActiveBlob();
      document.documentElement.classList.remove('lightbox-open', 'lightbox-closing');
      syncLightboxThemeColor(false);
      if (dialog.open && typeof dialog.close === 'function') {
        try { dialog.close(); } catch (e) {}
      }
      if (dialog.parentNode) {
        dialog.remove();
      }
    };
  }

  function resetCardTilts(scope) {
    scope.querySelectorAll('.photo-item-card').forEach((card) => {
      card.classList.remove('is-light-tracking');
      card.style.removeProperty('--rx');
      card.style.removeProperty('--ry');
      card.style.removeProperty('--sx');
      card.style.removeProperty('--sy');
      card.style.removeProperty('--sheen-angle');
      card.style.removeProperty('--glare-opacity');
    });
  }

  function initPhotoViewSwitch() {
    const listEl = document.querySelector('.photo-list');
    const btns = Array.from(document.querySelectorAll('.photo-view-btn[data-photo-view]'));
    if (!listEl || !btns.length || listEl.dataset.viewSwitchBound === '1') return;
    listEl.dataset.viewSwitchBound = '1';

    const toolbarEl = document.querySelector('.photo-set-toolbar');

    function applyViewState(next) {
      listEl.dataset.view = next;
      btns.forEach((btn) => {
        btn.setAttribute('aria-pressed', String(btn.dataset.photoView === next));
      });
    }

    function setView(view) {
      const next = view === 'sheet' ? 'sheet' : 'gallery';
      if (listEl.dataset.view === next) return;

      if (prefersReducedMotionLocal() || typeof document.startViewTransition !== 'function') {
        applyViewState(next);
        return;
      }

      if (activeSwitchTransition) {
        try { activeSwitchTransition.skipTransition(); } catch (e) {}
        activeSwitchTransition = null;
      }

      resetCardTilts(listEl);

      const vh = window.innerHeight || document.documentElement.clientHeight || 900;
      const frames = Array.from(listEl.querySelectorAll('.photo-frame'));
      let anchorFrame = null;
      let anchorIdx = 0;

      for (let i = 0; i < frames.length; i += 1) {
        const r = frames[i].getBoundingClientRect();
        if (r.bottom > 64) {
          anchorFrame = frames[i];
          anchorIdx = i;
          break;
        }
      }

      const wasScrolledPastToolbar = Boolean(toolbarEl && toolbarEl.getBoundingClientRect().top < 16);

      // 优先挑选当前视口附近已解码的最多 12 张照片参与原位缩放重排
      const MAX_MORPH = 12;
      const MAX_RISE = 12;
      const candidates = [];
      for (let i = 0; i < frames.length; i += 1) {
        const img = frames[i].querySelector('img');
        if (!img || !img.complete || img.naturalWidth <= 0) continue;
        const r = img.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        if (r.bottom > -240 && r.top < vh * 2.1) {
          candidates.push({ frame: frames[i], img, dist: Math.abs(i - anchorIdx), idx: i });
        }
      }
      candidates.sort((a, b) => a.dist - b.dist || a.idx - b.idx);
      const selected = candidates.slice(0, MAX_MORPH);
      const morphedFrames = new Set();

      const tagged = [];
      selected.forEach((item, slot) => {
        item.img.style.viewTransitionName = `vt-sheet-${slot}`;
        tagged.push(item.img);
        morphedFrames.add(item.frame);
      });

      const navEl = document.querySelector('.nav-container');
      if (navEl) {
        const nr = navEl.getBoundingClientRect();
        if (nr.top >= -2 && nr.bottom <= vh) {
          navEl.style.viewTransitionName = 'vt-nav';
          tagged.push(navEl);
        }
      }
      if (toolbarEl) {
        const tr = toolbarEl.getBoundingClientRect();
        if (tr.bottom > 0 && tr.top < vh) {
          toolbarEl.style.viewTransitionName = 'vt-photo-toolbar';
          tagged.push(toolbarEl);
        }
      }

      const rootEl = document.documentElement;
      rootEl.classList.remove('vt-photo-enter', 'vt-photo-reveal');
      rootEl.classList.add('vt-sheet-switch');

      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        clearTimeout(failsafe);
        tagged.forEach((el) => {
          el.style.viewTransitionName = '';
        });
        rootEl.classList.remove('vt-sheet-switch');
        if (activeSwitchTransition === vt) {
          activeSwitchTransition = null;
        }
      };

      const vt = document.startViewTransition(() => {
        applyViewState(next);
        if (wasScrolledPastToolbar && anchorFrame) {
          anchorFrame.scrollIntoView({ block: 'start', behavior: 'instant' });
          window.scrollBy(0, -28);
        }
        // 为新布局中进入视口的其余照片挂上独立入场标签，实现错峰「由下往上浮现」
        let riseSlot = 0;
        for (let i = 0; i < frames.length && riseSlot < MAX_RISE; i += 1) {
          const frame = frames[i];
          if (morphedFrames.has(frame)) continue;
          const r = frame.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) continue;
          if (r.bottom > -40 && r.top < vh + 120) {
            const img = frame.querySelector('img');
            if (img && img.loading === 'lazy') {
              img.loading = 'eager';
            }
            frame.style.viewTransitionName = `vt-sheet-rise-${riseSlot}`;
            tagged.push(frame);
            riseSlot += 1;
          }
        }
      });
      activeSwitchTransition = vt;

      const failsafe = setTimeout(cleanup, 950);
      vt.finished.finally(cleanup);
    }

    btns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.photoView || 'gallery';
        setView(target);
      });
    });
  }

  function initPhotoSetPage() {
    initPhotoViewSwitch();
    initPhotoLightbox();
  }

  window.initPhotoSetPage = initPhotoSetPage;
  window.destroyPhotoSetPage = destroyPhotoSetPage;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPhotoSetPage);
  } else {
    initPhotoSetPage();
  }
})();
