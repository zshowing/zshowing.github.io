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
