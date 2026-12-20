(function() {
  'use strict';

  const PREV_SVG = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M15 18l-6-6 6-6"/></svg>';
  const NEXT_SVG = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M9 18l6-6-6-6"/></svg>';
  const CLOSE_SVG = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M18 6L6 18M6 6l12 12"/></svg>';

  const IMAGE_EXT_RE = /\.(jpe?g|png|gif|webp|avif|bmp|svg)(?:[?#].*)?$/i;
  const RAW_FILENAME_RE = /\.(jpe?g|png|gif|webp|avif|bmp|svg)$/i;
  const HASH_LIKE_RE = /^[a-z0-9_-]{14,}$/i;
  const activeCleanups = [];

  function destroyContentMedia() {
    while (activeCleanups.length) {
      const fn = activeCleanups.pop();
      try { fn(); } catch (e) {}
    }
  }

  function isEligibleImage(img) {
    if (!img || !img.getAttribute('src')) return false;
    if (img.classList.contains('no-lightbox') || img.closest('.sns')) return false;

    const parentLink = img.closest('a[href]');
    if (parentLink) {
      const href = parentLink.getAttribute('href') || '';
      if (!IMAGE_EXT_RE.test(href)) return false;
    }

    if (img.complete && img.naturalWidth > 0 && img.naturalWidth < 120 && img.naturalHeight < 120) {
      return false;
    }
    return true;
  }

  function getImageCaption(img) {
    const figure = img.closest('figure');
    if (figure) {
      const figcaption = figure.querySelector('figcaption');
      if (figcaption && figcaption.textContent.trim()) {
        return figcaption.textContent.trim();
      }
    }
    const alt = (img.getAttribute('alt') || '').trim();
    if (!alt || RAW_FILENAME_RE.test(alt) || HASH_LIKE_RE.test(alt)) {
      return '';
    }
    return alt;
  }

  function getFullSrc(img) {
    if (img.dataset.fullSrc) return img.dataset.fullSrc;
    const parentLink = img.closest('a[href]');
    if (parentLink) {
      const href = parentLink.getAttribute('href') || '';
      if (IMAGE_EXT_RE.test(href)) return parentLink.href;
    }
    return img.currentSrc || img.src || '';
  }

  function fullScreenImages(selector) {
    const root = document.querySelector(selector);
    if (!root || root.dataset.lightboxInit === 'true') return;

    const candidates = Array.from(root.querySelectorAll('img')).filter(isEligibleImage);
    if (!candidates.length) return;

    root.dataset.lightboxInit = 'true';

    // 动态维护当前有效组图列表（排除加载后发现属于小图标的图片）
    const activeImages = candidates.slice();

    const dialog = document.createElement('dialog');
    dialog.className = 'photo-lightbox';
    dialog.setAttribute('aria-label', '正文大图浏览');
    dialog.setAttribute('closedby', 'any');

    dialog.innerHTML =
      '<div class="photo-lightbox-bar">' +
        '<div class="photo-lightbox-meta">' +
          '<span class="photo-lightbox-counter" aria-live="polite"></span>' +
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
      '<div class="photo-lightbox-caption" aria-live="polite"></div>' +
      '<div class="photo-lightbox-hint" aria-hidden="true">← / → 切换 · Esc 关闭</div>';

    document.body.appendChild(dialog);

    const counterEl = dialog.querySelector('.photo-lightbox-counter');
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
    const captionEl = dialog.querySelector('.photo-lightbox-caption');
    const hintEl = dialog.querySelector('.photo-lightbox-hint');

    let currentIndex = 0;
    let loadToken = 0;
    let activeAbort = null;
    let activeBlobRevoke = null;
    const preloaded = new Set();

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

    function syncNavChrome() {
      const multi = activeImages.length > 1;
      prevBtn.hidden = !multi;
      nextBtn.hidden = !multi;
      counterEl.hidden = !multi;
      hintEl.textContent = multi ? '← / → 切换 · Esc 关闭' : 'Esc 关闭';
    }

    function preloadIndex(idx) {
      const total = activeImages.length;
      if (total <= 1) return;
      const target = ((idx % total) + total) % total;
      const src = getFullSrc(activeImages[target]);
      if (!src || preloaded.has(src)) return;
      preloaded.add(src);
      const loader = new Image();
      loader.src = src;
    }

    function show(index) {
      const total = activeImages.length;
      if (!total) return;
      currentIndex = ((index % total) + total) % total;

      syncNavChrome();

      const source = activeImages[currentIndex];
      const src = getFullSrc(source);
      const caption = getImageCaption(source);
      const alt = caption || source.alt || `第 ${currentIndex + 1} 张图片`;

      counterEl.textContent = `${currentIndex + 1} / ${total}`;
      imgEl.alt = alt;
      captionEl.textContent = caption;
      captionEl.hidden = !caption;

      const token = ++loadToken;
      if (activeAbort) {
        activeAbort.abort();
        activeAbort = null;
      }
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      activeAbort = controller;

      function applyImage(url, revokeFn) {
        const prevRevoke = activeBlobRevoke;
        activeBlobRevoke = revokeFn || null;
        imgEl.src = url;
        if (prevRevoke && prevRevoke !== activeBlobRevoke) {
          prevRevoke();
        }
      }

      function loadViaImageElement() {
        const loader = new Image();
        loader.onload = () => {
          if (token !== loadToken) return;
          applyImage(src, null);
          hideSpinner();
          requestAnimationFrame(() => {
            imgEl.classList.remove('is-loading');
          });
        };
        loader.onerror = () => {
          if (token !== loadToken) return;
          applyImage(src, null);
          hideSpinner();
          imgEl.classList.remove('is-loading');
        };
        loader.src = src;

        if (loader.complete && loader.naturalWidth > 0) {
          applyImage(src, null);
          hideSpinner();
          imgEl.classList.remove('is-loading');
        }
      }

      imgEl.classList.add('is-loading');
      showSpinner();

      if (typeof fetchImageWithProgress === 'function') {
        fetchImageWithProgress(src, {
          signal: controller ? controller.signal : undefined,
          onProgress(ratio) {
            if (token !== loadToken || !spinnerRing) return;
            spinnerRing.setProgress(ratio);
          }
        })
          .then((res) => {
            if (token !== loadToken) {
              if (res && typeof res.revoke === 'function') res.revoke();
              return;
            }
            if (res && res.blobUrl) {
              applyImage(res.blobUrl, res.revoke);
              hideSpinner();
              requestAnimationFrame(() => {
                imgEl.classList.remove('is-loading');
              });
            } else {
              loadViaImageElement();
            }
          })
          .catch((err) => {
            if (err && err.name === 'AbortError') return;
            if (token !== loadToken) return;
            loadViaImageElement();
          });
      } else {
        loadViaImageElement();
      }

      if (total > 1) {
        preloadIndex(currentIndex + 1);
        preloadIndex(currentIndex - 1);
      }
    }

    function openForImage(img) {
      const idx = activeImages.indexOf(img);
      if (idx < 0) return;
      show(idx);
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
      releaseActiveBlob();
      document.documentElement.classList.remove('lightbox-open');
      const targetImg = activeImages[currentIndex];
      if (targetImg) {
        targetImg.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
        targetImg.focus({ preventScroll: true });
      }
    }

    function detachSmallImage(img) {
      const pos = activeImages.indexOf(img);
      if (pos >= 0) activeImages.splice(pos, 1);
      img.classList.remove('is-lightbox-trigger');
      img.removeAttribute('tabindex');
      img.removeAttribute('role');
      img.removeAttribute('aria-label');
    }

    candidates.forEach((img, idx) => {
      img.classList.add('is-lightbox-trigger');
      img.tabIndex = 0;
      img.setAttribute('role', 'button');
      const cap = getImageCaption(img);
      img.setAttribute('aria-label', `查看大图：${cap || `第 ${idx + 1} 张图片`}`);

      if (!img.complete) {
        img.addEventListener('load', () => {
          if (img.naturalWidth > 0 && img.naturalWidth < 120 && img.naturalHeight < 120) {
            detachSmallImage(img);
          }
        }, { once: true });
      }

      img.addEventListener('click', (e) => {
        if (activeImages.indexOf(img) < 0) return;
        const parentLink = img.closest('a[href]');
        if (parentLink && IMAGE_EXT_RE.test(parentLink.getAttribute('href') || '')) {
          e.preventDefault();
        }
        openForImage(img);
      });

      img.addEventListener('keydown', (e) => {
        if (activeImages.indexOf(img) < 0) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openForImage(img);
        }
      });
    });

    closeBtn.addEventListener('click', closeLightbox);
    prevBtn.addEventListener('click', () => show(currentIndex - 1));
    nextBtn.addEventListener('click', () => show(currentIndex + 1));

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
        show(activeImages.length - 1);
      }
    });

    // 移动端左右滑动切图
    let touchStartX = 0;
    let touchStartY = 0;
    let trackingTouch = false;

    stageEl.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1 || activeImages.length <= 1) {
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
    activeCleanups.push(() => {
      if (activeAbort) {
        try { activeAbort.abort(); } catch (e) {}
        activeAbort = null;
      }
      releaseActiveBlob();
      try { if (dialog.open) dialog.close(); } catch (e) {}
      dialog.remove();
    });
  }

  window.fullScreenImages = fullScreenImages;
  window.destroyContentMedia = destroyContentMedia;
})();
