(function () {
  if (window.__JON_TWIKOO_INIT__) return;
  window.__JON_TWIKOO_INIT__ = true;

  const SCRIPT_TIMEOUT_MS = 8000;
  let activeObserver = null;
  let mountToken = 0;
  let scriptLoadPromise = null;

  function normalizeCommentPath(raw) {
    let path = (typeof raw === 'string' && raw.trim()) ? raw.trim() : window.location.pathname;
    try {
      if (/^https?:\/\//i.test(path)) {
        path = new URL(path).pathname;
      }
    } catch (e) {}
    path = path.split('#')[0].split('?')[0];
    if (!path.startsWith('/')) path = '/' + path;
    path = path.replace(/\/index\.html$/i, '/');
    if (path.length > 1 && !path.endsWith('/') && !/\.html$/i.test(path)) path += '/';
    return path;
  }

  function wantsImmediateByHash() {
    const hash = window.location.hash || '';
    return hash === '#tcomment' || hash === '#comments-wrapper' || hash === '#twikoo' || hash.startsWith('#comment-');
  }

  function setStatus(container, text, showRetry, onRetry) {
    if (!container) return;
    const p = document.createElement('p');
    p.className = 'twikoo-placeholder';
    p.setAttribute('role', 'status');
    p.textContent = text;
    if (showRetry && typeof onRetry === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'twikoo-retry-btn';
      btn.textContent = '重试';
      btn.addEventListener('click', onRetry);
      p.appendChild(document.createTextNode(' '));
      p.appendChild(btn);
    }
    container.replaceChildren(p);
  }

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      if (!src) {
        reject(new Error('Empty script src'));
        return;
      }
      const script = document.createElement('script');
      let settled = false;
      const done = (ok, err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (ok) {
          resolve();
        } else {
          script.remove();
          reject(err || new Error('Failed to load ' + src));
        }
      };
      const timer = setTimeout(() => done(false, new Error('Script timeout: ' + src)), SCRIPT_TIMEOUT_MS);
      script.src = src;
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.fetchPriority = 'low';
      script.setAttribute('fetchpriority', 'low');
      script.addEventListener('load', () => {
        if (window.twikoo && typeof window.twikoo.init === 'function') {
          done(true);
        } else {
          done(false, new Error('Twikoo global missing after load'));
        }
      }, { once: true });
      script.addEventListener('error', () => done(false, new Error('Script error: ' + src)), { once: true });
      document.head.appendChild(script);
    });
  }

  function ensureTwikooScript(primaryUrl, fallbackUrl) {
    if (window.twikoo && typeof window.twikoo.init === 'function') {
      return Promise.resolve();
    }
    if (scriptLoadPromise) {
      return scriptLoadPromise;
    }
    const candidates = [primaryUrl, fallbackUrl].filter((u, idx, arr) => u && arr.indexOf(u) === idx);
    scriptLoadPromise = (async () => {
      let lastErr = new Error('No Twikoo CDN configured');
      for (let i = 0; i < candidates.length; i++) {
        try {
          await loadScriptOnce(candidates[i]);
          return;
        } catch (err) {
          lastErr = err;
        }
      }
      scriptLoadPromise = null;
      throw lastErr;
    })();
    return scriptLoadPromise;
  }

  function mountTwikoo(wrapper, token) {
    if (!wrapper || token !== mountToken || wrapper.dataset.twikooState === 'loading' || wrapper.dataset.twikooState === 'ready') {
      return;
    }
    const envId = (wrapper.dataset.twikooEnvId || '').trim();
    const mountEl = wrapper.querySelector('#tcomment');
    if (!envId || !mountEl) return;

    const path = normalizeCommentPath(wrapper.dataset.twikooPath || window.location.pathname);
    const lang = (wrapper.dataset.twikooLang || 'zh-CN').trim();
    const primaryCdn = (wrapper.dataset.twikooCdn || '').trim();
    const fallbackCdn = (wrapper.dataset.twikooFallbackCdn || '').trim();

    wrapper.dataset.twikooState = 'loading';
    setStatus(mountEl, '正在加载评论…', false);

    const retry = () => {
      if (token !== mountToken) return;
      wrapper.dataset.twikooState = 'idle';
      mountTwikoo(wrapper, token);
    };

    ensureTwikooScript(primaryCdn, fallbackCdn)
      .then(() => {
        if (token !== mountToken || !document.contains(wrapper)) return;
        const freshMount = wrapper.querySelector('#tcomment');
        if (!freshMount) return;
        freshMount.replaceChildren();
        return Promise.resolve(
          window.twikoo.init({
            envId,
            el: '#tcomment',
            path,
            lang
          })
        ).then(() => {
          if (token !== mountToken || !document.contains(wrapper)) return;
          wrapper.dataset.twikooState = 'ready';
        });
      })
      .catch(() => {
        if (token !== mountToken || !document.contains(wrapper)) return;
        wrapper.dataset.twikooState = 'error';
        const target = wrapper.querySelector('#tcomment') || wrapper;
        setStatus(target, '评论加载失败，请检查网络后', true, retry);
      });
  }

  function destroyTwikooComments() {
    mountToken += 1;
    if (activeObserver) {
      activeObserver.disconnect();
      activeObserver = null;
    }
  }

  function initTwikooComments() {
    destroyTwikooComments();
    const wrapper = document.getElementById('comments-wrapper');
    if (!wrapper) return;

    const token = mountToken;
    wrapper.dataset.twikooState = 'idle';

    const arm = () => {
      if (token !== mountToken || !document.contains(wrapper)) return;

      if (wantsImmediateByHash() || !('IntersectionObserver' in window)) {
        mountTwikoo(wrapper, token);
        return;
      }

      const observer = new IntersectionObserver(
        (entries) => {
          for (let i = 0; i < entries.length; i++) {
            if (entries[i].isIntersecting) {
              observer.disconnect();
              if (activeObserver === observer) activeObserver = null;
              mountTwikoo(wrapper, token);
              break;
            }
          }
        },
        { rootMargin: '280px 0px' }
      );
      activeObserver = observer;
      observer.observe(wrapper);
    };

    if (document.prerendering) {
      document.addEventListener('prerenderingchange', arm, { once: true });
    } else {
      arm();
    }
  }

  window.initTwikooComments = initTwikooComments;
  window.destroyTwikooComments = destroyTwikooComments;

  function boot() {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initTwikooComments, { once: true });
    } else {
      initTwikooComments();
    }
  }

  boot();
})();
