(function() {
  'use strict';

  const STORAGE_KEY = 'jon_likes_v1';
  const activeObservers = [];

  function destroyPostLikes() {
    while (activeObservers.length) {
      const obs = activeObservers.pop();
      try { obs.disconnect(); } catch (e) {}
    }
  }

  function normalizeSlug(raw) {
    if (!raw) return '';
    let s = String(raw).trim();
    s = s.replace(/\/index\.html$/i, '/');
    if (!s.startsWith('/')) s = '/' + s;
    if (!s.endsWith('/')) s += '/';
    return s;
  }

  function readLocalLikes() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function writeLocalLike(slug, liked) {
    try {
      const map = readLocalLikes();
      if (liked) {
        map[slug] = true;
      } else {
        delete map[slug];
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    } catch (e) {
      // ignore storage errors
    }
  }

  function initLikeWidget(widget) {
    if (!widget || widget.dataset.likeInit === '1') return;
    const btn = widget.querySelector('.like-btn');
    const labelEl = widget.querySelector('.like-label');
    const countEl = widget.querySelector('.like-count');
    if (!btn || !labelEl || !countEl) return;

    const slug = normalizeSlug(widget.dataset.likeSlug || window.location.pathname);
    const endpoint = widget.dataset.likeEndpoint || 'https://api.jon.observer/likes';
    if (!slug) return;
    widget.dataset.likeInit = '1';

    let liked = Boolean(readLocalLikes()[slug]);
    let serverCount = null;
    let inFlight = false;
    let burstTimer = null;
    let hintTimer = null;
    let fetched = false;

    function render(tempLabel) {
      btn.classList.toggle('is-liked', liked);
      btn.setAttribute('aria-pressed', String(liked));
      const baseLabel = liked ? '已喜欢' : '喜欢';
      labelEl.textContent = tempLabel || baseLabel;
      btn.setAttribute('aria-label', liked ? '取消喜欢' : '喜欢这篇内容');

      if (serverCount !== null && serverCount > 0) {
        countEl.textContent = String(serverCount);
        countEl.hidden = false;
      } else {
        countEl.textContent = '';
        countEl.hidden = true;
      }
    }

    function triggerBurst() {
      if (typeof prefersReducedMotion === 'function' && prefersReducedMotion()) return;
      clearTimeout(burstTimer);
      btn.classList.remove('is-bursting');
      void btn.offsetWidth;
      btn.classList.add('is-bursting');
      burstTimer = setTimeout(() => {
        btn.classList.remove('is-bursting');
      }, 540);
    }

    function fetchCount() {
      if (fetched) return;
      fetched = true;

      fetch(`${endpoint}?slug=${encodeURIComponent(slug)}`, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit'
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data && typeof data.count === 'number' && Number.isFinite(data.count)) {
            serverCount = Math.max(0, Math.floor(data.count));
            render();
          }
        })
        .catch(() => {
          // 离线或 Worker 尚未部署时静默保持本地可用
        });
    }

    btn.addEventListener('click', () => {
      if (inFlight) return;

      const prevLiked = liked;
      const prevCount = serverCount;
      const delta = liked ? -1 : 1;

      liked = !liked;
      if (serverCount !== null) {
        serverCount = Math.max(0, serverCount + delta);
      } else if (liked) {
        serverCount = 1;
      }

      writeLocalLike(slug, liked);
      render();
      if (liked) triggerBurst();

      inFlight = true;
      fetch(endpoint, {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, delta })
      })
        .then((res) =>
          res.json().catch(() => null).then((data) => ({ status: res.status, ok: res.ok, data }))
        )
        .then(({ status, ok, data }) => {
          if (ok && data && typeof data.count === 'number' && Number.isFinite(data.count)) {
            serverCount = Math.max(0, Math.floor(data.count));
            render();
          } else if (status === 429) {
            liked = prevLiked;
            serverCount = (data && typeof data.count === 'number') ? Math.max(0, Math.floor(data.count)) : prevCount;
            writeLocalLike(slug, liked);
            clearTimeout(hintTimer);
            render('点太快啦');
            hintTimer = setTimeout(() => render(), 1800);
          }
        })
        .catch(() => {
          // 网络不可用时保留本地点赞反馈
        })
        .finally(() => {
          inFlight = false;
        });
    });

    render();

    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          for (let i = 0; i < entries.length; i++) {
            if (entries[i].isIntersecting) {
              observer.disconnect();
              fetchCount();
              break;
            }
          }
        },
        { rootMargin: '260px 0px' }
      );
      observer.observe(widget);
      activeObservers.push(observer);
    } else {
      fetchCount();
    }
  }

  function initPostLikes() {
    document.querySelectorAll('.like-widget').forEach(initLikeWidget);
  }

  window.initPostLikes = initPostLikes;
  window.destroyPostLikes = destroyPostLikes;

  function startPostLikes() {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initPostLikes, { once: true });
    } else {
      initPostLikes();
    }
  }

  if (document.prerendering) {
    document.addEventListener('prerenderingchange', startPostLikes, { once: true });
  } else {
    startPostLikes();
  }
})();
