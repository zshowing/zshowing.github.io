(function() {
  'use strict';

  const PREV_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M15 18l-6-6 6-6"/></svg>';
  const NEXT_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M9 18l6-6-6-6"/></svg>';
  const sliderCleanups = [];

  function destroyAllSliders() {
    while (sliderCleanups.length) {
      const fn = sliderCleanups.pop();
      try { fn(); } catch (e) {}
    }
  }

  function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function initSlider(slider) {
    if (slider.dataset.sliderReady === 'true') return;

    const items = Array.from(slider.children);
    if (items.length <= 1) return;

    slider.dataset.sliderReady = 'true';
    slider.setAttribute('role', 'region');
    slider.setAttribute('aria-roledescription', 'carousel');
    slider.setAttribute('aria-label', '图片轮播');

    const viewport = document.createElement('div');
    viewport.className = 'image-slider-viewport';

    const track = document.createElement('div');
    track.className = 'image-slider-track';
    track.tabIndex = 0;

    const slides = items.map((item, idx) => {
      const slide = document.createElement('div');
      slide.className = 'image-slider-slide';
      slide.setAttribute('role', 'group');
      slide.setAttribute('aria-roledescription', 'slide');
      slide.setAttribute('aria-label', `${idx + 1} / ${items.length}`);
      slide.appendChild(item);
      track.appendChild(slide);
      return slide;
    });

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'image-slider-btn image-slider-prev';
    prevBtn.setAttribute('aria-label', '上一张');
    prevBtn.innerHTML = PREV_ICON;

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'image-slider-btn image-slider-next';
    nextBtn.setAttribute('aria-label', '下一张');
    nextBtn.innerHTML = NEXT_ICON;

    const dotsWrap = document.createElement('div');
    dotsWrap.className = 'image-slider-dots';
    dotsWrap.setAttribute('aria-label', '切换图片');

    const dots = slides.map((_, idx) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'image-slider-dot';
      dot.setAttribute('aria-label', `第 ${idx + 1} 张`);
      dot.addEventListener('click', () => goTo(idx));
      dotsWrap.appendChild(dot);
      return dot;
    });

    viewport.appendChild(track);
    viewport.appendChild(prevBtn);
    viewport.appendChild(nextBtn);

    slider.textContent = '';
    slider.appendChild(viewport);
    slider.appendChild(dotsWrap);

    let currentIndex = 0;
    let isProgrammatic = false;
    let programmaticTimer = null;
    let rafId = null;

    function updateHeight() {
      const activeSlide = slides[currentIndex];
      if (!activeSlide) return;
      const height = activeSlide.offsetHeight;
      if (height > 0) {
        track.style.height = height + 'px';
      }
    }

    function updateUI() {
      dots.forEach((dot, idx) => {
        const active = idx === currentIndex;
        dot.classList.toggle('is-active', active);
        if (active) {
          dot.setAttribute('aria-current', 'true');
        } else {
          dot.removeAttribute('aria-current');
        }
      });
    }

    function goTo(index) {
      const total = slides.length;
      const target = ((index % total) + total) % total;
      currentIndex = target;
      updateUI();
      updateHeight();

      isProgrammatic = true;
      clearTimeout(programmaticTimer);
      const reduced = prefersReducedMotion();
      track.scrollTo({
        left: target * track.clientWidth,
        behavior: reduced ? 'auto' : 'smooth'
      });
      programmaticTimer = setTimeout(() => {
        isProgrammatic = false;
      }, reduced ? 50 : 450);
    }

    function syncFromScroll() {
      const width = track.clientWidth;
      if (width <= 0) return;
      const idx = Math.max(0, Math.min(slides.length - 1, Math.round(track.scrollLeft / width)));
      if (idx !== currentIndex) {
        currentIndex = idx;
        updateUI();
        updateHeight();
      }
    }

    prevBtn.addEventListener('click', () => goTo(currentIndex - 1));
    nextBtn.addEventListener('click', () => goTo(currentIndex + 1));

    slider.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goTo(currentIndex - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goTo(currentIndex + 1);
      }
    });

    track.addEventListener('scroll', () => {
      if (isProgrammatic) return;
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        syncFromScroll();
      });
    }, { passive: true });

    if ('onscrollend' in window) {
      track.addEventListener('scrollend', () => {
        clearTimeout(programmaticTimer);
        isProgrammatic = false;
        syncFromScroll();
      });
    }

    // 自适应高度：监听图片加载与尺寸变化
    slider.querySelectorAll('img').forEach((img) => {
      if (!img.complete) {
        img.addEventListener('load', updateHeight, { once: true });
      }
    });

    let ro = null;
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(() => {
        updateHeight();
      });
      slides.forEach((slide) => ro.observe(slide));
    }

    const onResize = () => {
      updateHeight();
      track.scrollTo({
        left: currentIndex * track.clientWidth,
        behavior: 'auto'
      });
    };
    window.addEventListener('resize', onResize, { passive: true });

    sliderCleanups.push(() => {
      clearTimeout(programmaticTimer);
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      window.removeEventListener('resize', onResize);
    });

    updateUI();
    updateHeight();
  }

  function initAllSliders() {
    document.querySelectorAll('.image-slider').forEach(initSlider);
  }

  window.initAllSliders = initAllSliders;
  window.destroyAllSliders = destroyAllSliders;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAllSliders);
  } else {
    initAllSliders();
  }
})();
