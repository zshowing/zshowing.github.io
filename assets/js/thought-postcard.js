(function() {
  'use strict';

  const STORAGE_KEY = 'jon_thought_moments_v3';
  const EMPTY_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const AUTO_INTERVAL_MS = 15000;
  const SWAP_FADE_MS = 180;

  let periods = [];
  let items = [];
  let playlist = [];
  let currentPos = 0;
  let photoToken = 0;
  let isPaused = false;
  let isHovering = false;
  let isInViewport = true;
  let changeTimer = null;
  let swapTimer = null;

  function buildPlaylist(count) {
    const order = Array.from({ length: count }, (_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = order[i];
      order[i] = order[j];
      order[j] = tmp;
    }
    return order;
  }

  function wrapPos(pos, len) {
    if (len <= 0) return 0;
    return ((pos % len) + len) % len;
  }

  function parseDateParts(item) {
    const yearStr = String((item && item.y) || '').replace(/\D/g, '').slice(0, 4) || '2025';
    const raw = String((item && item.d) || '').trim();
    let month = '';
    let day = '';

    // 匹配 YYYY-M-D / YYYY.M.D
    let m = raw.match(/(?:20\d{2})[-./年](\d{1,2})[-./月](\d{1,2})/);
    if (m) {
      month = m[1].padStart(2, '0');
      day = m[2].padStart(2, '0');
    } else {
      // 匹配 M.D / M-D / M月D日
      m = raw.match(/(\d{1,2})\s*[.\-月/]\s*(\d{1,2})/);
      if (m) {
        month = m[1].padStart(2, '0');
        day = m[2].padStart(2, '0');
      } else {
        // 匹配 4月某日 等仅含月份
        m = raw.match(/(\d{1,2})\s*月/);
        if (m) {
          month = m[1].padStart(2, '0');
        }
      }
    }

    const digits = (month && day)
      ? (yearStr.slice(2) + month + day)
      : (month ? (yearStr + month) : (yearStr + '00'));

    const postmark = (month && day)
      ? `${yearStr.slice(2)}.${month}.${day}`
      : (month ? `${yearStr}.${month}` : yearStr);

    return {
      year: yearStr,
      digits: digits.padEnd(6, '0').slice(0, 6).split(''),
      postmark
    };
  }

  function buildTargetUrl(item) {
    const base = (item && item.u) ? item.u : '/thought/';
    if (item && item.a) {
      return `${base}#${encodeURIComponent(item.a)}`;
    }
    return base;
  }

  function scheduleNext(renderFn) {
    clearTimeout(changeTimer);
    if (isPaused || isHovering || !isInViewport || document.hidden || playlist.length <= 1) return;
    changeTimer = setTimeout(() => {
      renderFn(currentPos + 1, { immediate: false });
    }, AUTO_INTERVAL_MS);
  }

  function bindProximityFade(cardEl, controlsEl) {
    if (!cardEl || !controlsEl) return;

    const MIN_INSIDE_OPACITY = 0.18;
    let rafId = 0;
    let lastX = 0;
    let lastY = 0;

    function updateProximity() {
      rafId = 0;
      const cardRect = cardEl.getBoundingClientRect();
      const ctrlRect = controlsEl.getBoundingClientRect();
      if (!cardRect.width || !ctrlRect.width) return;

      const dx = Math.max(ctrlRect.left - lastX, 0, lastX - ctrlRect.right);
      const dy = Math.max(ctrlRect.top - lastY, 0, lastY - ctrlRect.bottom);
      const dist = Math.hypot(dx, dy);

      const maxDx = Math.max(ctrlRect.left - cardRect.left, cardRect.right - ctrlRect.right, 0);
      const maxDy = Math.max(cardRect.bottom - ctrlRect.bottom, ctrlRect.top - cardRect.top, 0);
      const maxDist = Math.hypot(maxDx, maxDy) || 1;

      const ratio = Math.max(0, Math.min(1, 1 - dist / maxDist));
      const opacity = MIN_INSIDE_OPACITY + (1 - MIN_INSIDE_OPACITY) * ratio;

      controlsEl.classList.add('is-tracking');
      controlsEl.style.setProperty('--ctrl-proximity', opacity.toFixed(3));
    }

    cardEl.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      lastX = e.clientX;
      lastY = e.clientY;
      if (!rafId) {
        rafId = requestAnimationFrame(updateProximity);
      }
    }, { passive: true });

    cardEl.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'mouse') return;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      controlsEl.classList.remove('is-tracking');
      controlsEl.style.setProperty('--ctrl-proximity', '0');
    });
  }

  function expandItem(raw) {
    if (!raw) return null;
    if (Array.isArray(raw)) {
      const p = periods[raw[0]] || ['', '', '/thought/'];
      const img = typeof raw[4] === 'string' ? raw[4] : '';
      return {
        y: p[0],
        p: p[1],
        u: p[2],
        d: raw[1] || '',
        a: raw[2] || '',
        t: raw[3] || '',
        img,
        i: Boolean(img || raw[4]),
        m: Boolean(raw[5])
      };
    }
    return raw;
  }

  function readCachedMoments() {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.periods) && Array.isArray(parsed.items) && parsed.items.length) {
        return parsed;
      }
    } catch (e) {
      // ignore storage restrictions
    }
    return null;
  }

  function writeCachedMoments(payload) {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (e) {
      // ignore storage quota errors
    }
  }

  function initThoughtPostcard() {
    const cardEl = document.getElementById('thought-postcard-card');
    const postcardEl = document.getElementById('thought-postcard');
    if (!cardEl || !postcardEl) return;

    const endpoint = cardEl.dataset.endpoint || '/thought/moments.json';
    const controlsEl = document.getElementById('thought-postcard-controls');
    const prevBtn = document.getElementById('thought-postcard-prev');
    const nextBtn = document.getElementById('thought-postcard-next');
    const toggleBtn = document.getElementById('thought-postcard-toggle');

    const codeBoxes = Array.from(cardEl.querySelectorAll('#tp-postcode .tp-code-box'));
    const periodEl = document.getElementById('tp-date-period');
    const dayEl = document.getElementById('tp-date-day');
    const hasImgEl = document.getElementById('tp-has-img');
    const textEl = document.getElementById('tp-message-text');
    const sourceLinkEl = document.getElementById('tp-source-link');
    const sourceLabelEl = document.getElementById('tp-source-label');
    const postmarkDateEl = document.getElementById('tp-postmark-date');
    const stampYearEl = document.getElementById('tp-stamp-year');
    const addrArchiveEl = document.getElementById('tp-addr-archive');
    const counterEl = document.getElementById('tp-counter');
    const clippedWrapEl = document.getElementById('tp-clipped-photo');
    const clippedImgEl = document.getElementById('tp-clipped-img');

    bindProximityFade(cardEl, controlsEl);

    function updateClippedPhoto(item, targetUrl) {
      if (!clippedWrapEl || !clippedImgEl) return;
      const token = ++photoToken;
      const imgSrc = item && item.img ? item.img : '';

      if (!imgSrc) {
        clippedWrapEl.hidden = true;
        clippedWrapEl.classList.remove('is-photo-loaded');
        postcardEl.classList.remove('has-clipped-photo');
        clippedImgEl.src = EMPTY_GIF;
        return;
      }

      clippedWrapEl.href = targetUrl;
      clippedWrapEl.hidden = false;
      clippedWrapEl.classList.remove('is-photo-loaded');
      postcardEl.classList.add('has-clipped-photo');
      clippedImgEl.alt = item.d ? `${item.p} · ${item.d} 配图` : '想法配图';

      const loader = new Image();
      loader.decoding = 'async';
      const commit = () => {
        if (token !== photoToken) return;
        clippedImgEl.src = imgSrc;
        requestAnimationFrame(() => {
          if (token === photoToken) clippedWrapEl.classList.add('is-photo-loaded');
        });
      };
      loader.onload = () => {
        if (typeof loader.decode === 'function') {
          loader.decode().then(commit, commit);
        } else {
          commit();
        }
      };
      loader.onerror = () => {
        if (token !== photoToken) return;
        clippedWrapEl.hidden = true;
        postcardEl.classList.remove('has-clipped-photo');
      };
      loader.src = imgSrc;
      if (loader.complete && loader.naturalWidth > 0) {
        commit();
      }
    }

    function applyItem(item, origIndex) {
      const dateInfo = parseDateParts(item);
      const targetUrl = buildTargetUrl(item);

      codeBoxes.forEach((box, idx) => {
        box.textContent = dateInfo.digits[idx] || '';
      });

      if (periodEl) periodEl.textContent = item.p || dateInfo.year;
      if (dayEl) dayEl.textContent = item.d || '';
      if (hasImgEl) hasImgEl.hidden = !item.i;
      if (textEl) textEl.textContent = item.t || '';
      if (sourceLinkEl) sourceLinkEl.href = targetUrl;
      if (sourceLabelEl) sourceLabelEl.textContent = item.m ? '阅读全文' : '查看原条目';
      if (postmarkDateEl) postmarkDateEl.textContent = dateInfo.postmark;
      if (stampYearEl) stampYearEl.textContent = dateInfo.year;
      if (addrArchiveEl) {
        addrArchiveEl.href = targetUrl;
        addrArchiveEl.textContent = item.d ? `${item.p} · ${item.d}` : (item.p || '日常想法存档');
      }
      if (counterEl) {
        const displayNo = String(items.length - origIndex).padStart(4, '0');
        counterEl.textContent = `#${displayNo} / ${items.length}`;
      }
      updateClippedPhoto(item, targetUrl);
    }

    function showPosition(pos, options) {
      if (!items.length || !playlist.length) return;
      clearTimeout(changeTimer);
      clearTimeout(swapTimer);

      currentPos = wrapPos(pos, playlist.length);
      const origIndex = playlist[currentPos];
      const item = expandItem(items[origIndex]);
      if (!item) return;
      const immediate = Boolean(options && options.immediate) || (typeof prefersReducedMotion === 'function' && prefersReducedMotion());

      if (immediate) {
        applyItem(item, origIndex);
        postcardEl.classList.remove('is-swapping');
        postcardEl.classList.add('is-ready');
        scheduleNext(showPosition);
        return;
      }

      postcardEl.classList.add('is-swapping');
      swapTimer = setTimeout(() => {
        applyItem(item, origIndex);
        requestAnimationFrame(() => {
          postcardEl.classList.remove('is-swapping');
          postcardEl.classList.add('is-ready');
        });
        scheduleNext(showPosition);
      }, SWAP_FADE_MS);
    }

    function mountPayload(payload) {
      if (!payload || !Array.isArray(payload.periods) || !Array.isArray(payload.items) || !payload.items.length) return;
      periods = payload.periods;
      items = payload.items;
      playlist = buildPlaylist(items.length);
      currentPos = 0;
      showPosition(0, { immediate: true });
    }

    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        showPosition(currentPos - 1, { immediate: false });
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        showPosition(currentPos + 1, { immediate: false });
      });
    }

    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        isPaused = !isPaused;
        toggleBtn.setAttribute('aria-pressed', String(isPaused));
        const label = isPaused ? '继续自动切换' : '暂停自动切换';
        toggleBtn.setAttribute('aria-label', label);
        toggleBtn.title = label;
        if (controlsEl) controlsEl.classList.toggle('is-paused', isPaused);
        if (isPaused) {
          clearTimeout(changeTimer);
        } else {
          scheduleNext(showPosition);
        }
      });
    }

    cardEl.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse') return;
      isHovering = true;
      clearTimeout(changeTimer);
    });

    cardEl.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'mouse') return;
      isHovering = false;
      scheduleNext(showPosition);
    });

    if (typeof IntersectionObserver === 'function') {
      const io = new IntersectionObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        isInViewport = entry.isIntersecting;
        if (!isInViewport) {
          clearTimeout(changeTimer);
        } else {
          scheduleNext(showPosition);
        }
      }, { threshold: 0.1 });
      io.observe(cardEl);
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        clearTimeout(changeTimer);
      } else {
        scheduleNext(showPosition);
      }
    });

    const cached = readCachedMoments();
    if (cached) {
      mountPayload(cached);
      return;
    }

    fetch(endpoint, { credentials: 'same-origin', headers: { 'Accept': 'application/json' } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || !Array.isArray(data.periods) || !Array.isArray(data.items) || !data.items.length) return;
        writeCachedMoments(data);
        mountPayload(data);
      })
      .catch(() => {
        if (textEl) textEl.textContent = '旧想法明信片加载失败，可直接翻阅下方历年存档。';
        postcardEl.classList.add('is-ready');
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initThoughtPostcard, { once: true });
  } else {
    initThoughtPostcard();
  }
})();
