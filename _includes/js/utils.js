// 常量定义
const CONFIG = {
  IMAGE_RATIO_W: 1200,
  IMAGE_RATIO_H: 800,
  FADE_DURATION: 1000,
  CHANGE_INTERVAL: 10000,
  ANIMATE_DURATION: 500,
  SCROLL_THROTTLE: 100
};

function calculateImageHeight(width, imageWidth, imageHeight) {
  if (!imageWidth) return 0;
  return (width / imageWidth) * imageHeight;
}

function prefersReducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

// 节流函数（支持首尾调用，避免滚动结束时漏掉最后一次位置更新）
function throttle(func, delay) {
  let lastCall = 0;
  let trailingTimer = null;

  return function(...args) {
    const now = Date.now();
    const remaining = delay - (now - lastCall);

    if (remaining <= 0) {
      if (trailingTimer) {
        clearTimeout(trailingTimer);
        trailingTimer = null;
      }
      lastCall = now;
      func.apply(this, args);
    } else if (!trailingTimer) {
      trailingTimer = setTimeout(() => {
        trailingTimer = null;
        lastCall = Date.now();
        func.apply(this, args);
      }, remaining);
    }
  };
}

// 统一 SVG 环形加载器（支持真实 0-100% 字节进度 + 不确定态平滑旋转降级）
const IMG_RING_CIRCUMFERENCE = 2 * Math.PI * 18;

function bindProgressRing(el, options) {
  const showPercent = Boolean(options && options.showPercent);
  const arc = el ? el.querySelector('.img-progress-arc') : null;
  const pctEl = el ? el.querySelector('.img-progress-pct') : null;

  function setProgress(ratio) {
    if (!el || !arc) return;
    const clamped = Math.max(0, Math.min(1, Number(ratio) || 0));
    el.classList.add('is-determinate');
    arc.style.strokeDashoffset = (IMG_RING_CIRCUMFERENCE * (1 - clamped)).toFixed(2);
    if (pctEl && showPercent) {
      pctEl.textContent = Math.round(clamped * 100) + '%';
    }
  }

  function reset() {
    if (!el || !arc) return;
    el.classList.remove('is-determinate');
    arc.style.strokeDashoffset = '';
    if (pctEl) pctEl.textContent = '';
  }

  return { el, setProgress, reset };
}

function createProgressRing(options) {
  const opts = options || {};
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const wrap = document.createElement('span');
  wrap.className = 'img-progress-ring' + (opts.className ? ' ' + opts.className : '');
  wrap.setAttribute('aria-hidden', 'true');

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'img-progress-svg');
  svg.setAttribute('viewBox', '0 0 44 44');
  svg.setAttribute('width', '44');
  svg.setAttribute('height', '44');

  const track = document.createElementNS(SVG_NS, 'circle');
  track.setAttribute('class', 'img-progress-track');
  track.setAttribute('cx', '22');
  track.setAttribute('cy', '22');
  track.setAttribute('r', '18');
  track.setAttribute('fill', 'none');
  track.setAttribute('stroke-width', '2');

  const arc = document.createElementNS(SVG_NS, 'circle');
  arc.setAttribute('class', 'img-progress-arc');
  arc.setAttribute('cx', '22');
  arc.setAttribute('cy', '22');
  arc.setAttribute('r', '18');
  arc.setAttribute('fill', 'none');
  arc.setAttribute('stroke-width', '2');

  svg.appendChild(track);
  svg.appendChild(arc);
  wrap.appendChild(svg);

  if (opts.showPercent) {
    const pct = document.createElement('span');
    pct.className = 'img-progress-pct';
    wrap.appendChild(pct);
  }

  return bindProgressRing(wrap, { showPercent: Boolean(opts.showPercent) });
}

// 同源图片流式下载（支持实时字节进度；不可用、跨域或无 Content-Length 时静默返回 null 交回原生 <img>）
async function fetchImageWithProgress(url, options) {
  const opts = options || {};
  if (
    !url ||
    typeof fetch !== 'function' ||
    typeof ReadableStream !== 'function' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return null;
  }

  let parsed;
  try {
    parsed = new URL(url, window.location.origin);
  } catch (e) {
    return null;
  }
  if (parsed.origin !== window.location.origin) {
    return null;
  }

  let res;
  try {
    res = await fetch(parsed.href, {
      mode: 'cors',
      credentials: 'same-origin',
      signal: opts.signal
    });
  } catch (err) {
    if (err && err.name === 'AbortError') throw err;
    return null;
  }

  if (!res || !res.ok || !res.body || typeof res.body.getReader !== 'function') {
    return null;
  }

  const total = Number(res.headers.get('content-length')) || 0;
  if (total <= 0) {
    try {
      await res.body.cancel();
    } catch (e) {
      // ignore cancel errors
    }
    return null;
  }

  const reader = res.body.getReader();
  const chunks = [];
  let loaded = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength) {
        chunks.push(value);
        loaded += value.byteLength;
        if (typeof opts.onProgress === 'function') {
          opts.onProgress(Math.min(1, loaded / total), loaded, total);
        }
      }
    }
  } catch (err) {
    if (err && err.name === 'AbortError') throw err;
    return null;
  }

  const type = res.headers.get('content-type') || 'image/jpeg';
  const blobUrl = URL.createObjectURL(new Blob(chunks, { type }));
  return {
    blobUrl,
    revoke() {
      URL.revokeObjectURL(blobUrl);
    }
  };
}
