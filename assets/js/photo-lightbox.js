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
          '<span class="photo-lightbox-spinner" aria-hidden="true"></span>' +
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
    const spinnerEl = dialog.querySelector('.photo-lightbox-spinner');
    const imgEl = dialog.querySelector('.photo-lightbox-img');

    if (photos.length <= 1) {
      prevBtn.hidden = true;
      nextBtn.hidden = true;
    }

    let currentIndex = 0;
    let loadToken = 0;
    const preloaded = new Set();
    const loadedFull = new Set();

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
      const hasPreview = Boolean(previewSrc && previewSrc !== fullSrc && source.complete && source.naturalWidth > 0);
      const alreadyFull = loadedFull.has(fullSrc) || previewSrc === fullSrc;

      if (alreadyFull) {
        spinnerEl.classList.remove('is-visible');
        setStatus('');
        imgEl.src = fullSrc;
        imgEl.classList.remove('is-loading');
      } else if (hasPreview) {
        // 先 0ms 瞬时呈现已缓存的 WebP 预览，同时后台静默升级为高清原图 JPG
        spinnerEl.classList.remove('is-visible');
        imgEl.src = previewSrc;
        imgEl.classList.remove('is-loading');
        setStatus('正在加载原图…');

        const loader = new Image();
        loader.onload = () => {
          loadedFull.add(fullSrc);
          if (token !== loadToken) return;
          imgEl.src = fullSrc;
          setStatus('');
        };
        loader.onerror = () => {
          if (token !== loadToken) return;
          setStatus('');
        };
        loader.src = fullSrc;

        if (loader.complete && loader.naturalWidth > 0) {
          loadedFull.add(fullSrc);
          imgEl.src = fullSrc;
          setStatus('');
        }
      } else {
        setStatus('');
        imgEl.classList.add('is-loading');
        spinnerEl.classList.add('is-visible');

        const loader = new Image();
        loader.onload = () => {
          loadedFull.add(fullSrc);
          if (token !== loadToken) return;
          imgEl.src = fullSrc;
          spinnerEl.classList.remove('is-visible');
          requestAnimationFrame(() => {
            imgEl.classList.remove('is-loading');
          });
        };
        loader.onerror = () => {
          if (token !== loadToken) return;
          imgEl.src = previewSrc || fullSrc;
          spinnerEl.classList.remove('is-visible');
          imgEl.classList.remove('is-loading');
        };
        loader.src = fullSrc;

        if (loader.complete && loader.naturalWidth > 0) {
          loadedFull.add(fullSrc);
          imgEl.src = fullSrc;
          spinnerEl.classList.remove('is-visible');
          imgEl.classList.remove('is-loading');
        }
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

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPhotoLightbox);
  } else {
    initPhotoLightbox();
  }
})();
