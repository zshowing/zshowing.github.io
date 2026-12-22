(function() {
  'use strict';

  const PREV_SVG = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M15 18l-6-6 6-6"/></svg>';
  const NEXT_SVG = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M9 18l6-6-6-6"/></svg>';
  const CLOSE_SVG = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M18 6L6 18M6 6l12 12"/></svg>';

  function initPhotoLightbox() {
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
    const preloaded = new Set();
    const loadedFull = new Set();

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

    function show(index) {
      const total = photos.length;
      currentIndex = ((index % total) + total) % total;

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
      } else if (hasPreview) {
        // 先 0ms 瞬时呈现已缓存的 WebP 预览，同时流式升级高清原图并实时回报百分比
        hideSpinner();
        applyImage(previewSrc, null);
        imgEl.classList.remove('is-loading');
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
            });
          },
          () => {
            applyImage(previewSrc || fullSrc, null);
            hideSpinner();
            imgEl.classList.remove('is-loading');
          }
        );
      }

      if (total > 1) {
        preloadIndex(currentIndex + 1);
        preloadIndex(currentIndex - 1);
      }
    }

    function openAt(index) {
      show(index);
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) {
          dialog.showModal();
        }
      } else {
        dialog.setAttribute('open', '');
      }
      document.documentElement.classList.add('lightbox-open');
    }

    function closeLightbox() {
      if (dialog.open && typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
        handleCloseCleanup();
      }
    }

    function handleCloseCleanup() {
      loadToken += 1;
      if (activeAbort) {
        activeAbort.abort();
        activeAbort = null;
      }
      hideSpinner();
      setStatus('');
      releaseActiveBlob();
      document.documentElement.classList.remove('lightbox-open');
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
    prevBtn.addEventListener('click', () => show(currentIndex - 1));
    nextBtn.addEventListener('click', () => show(currentIndex + 1));

    // 点击图片及按钮以外的暗色区域关闭灯箱
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog || e.target === stageEl || e.target === frameEl) {
        closeLightbox();
      }
    });

    dialog.addEventListener('close', handleCloseCleanup);

    dialog.addEventListener('keydown', (e) => {
      if (!dialog.open) return;
      if (e.key === 'ArrowLeft' || e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        show(currentIndex - 1);
      } else if (e.key === 'ArrowRight' || e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        show(currentIndex + 1);
      } else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        show(currentIndex + 1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        show(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        show(photos.length - 1);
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
          show(currentIndex + 1);
        } else {
          show(currentIndex - 1);
        }
      }
    }, { passive: true });
  }

  function initPhotoViewSwitch() {
    const listEl = document.querySelector('.photo-list');
    const btns = Array.from(document.querySelectorAll('.photo-view-btn[data-photo-view]'));
    if (!listEl || !btns.length) return;

    function setView(view) {
      const next = view === 'sheet' ? 'sheet' : 'gallery';
      listEl.dataset.view = next;
      btns.forEach((btn) => {
        btn.setAttribute('aria-pressed', String(btn.dataset.photoView === next));
      });
    }

    btns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.photoView || 'gallery';
        if (listEl.dataset.view === target) return;
        setView(target);
      });
    });
  }

  function initPhotoSetPage() {
    initPhotoViewSwitch();
    initPhotoLightbox();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPhotoSetPage);
  } else {
    initPhotoSetPage();
  }
})();
