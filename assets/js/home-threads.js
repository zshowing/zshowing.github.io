(function() {
  'use strict';

  const STORAGE_KEY = 'jon_threads_cache_v2';
  const EXPECTED_SCHEMA = 2;
  const CLIENT_CACHE_TTL_MS = 60 * 1000;
  const FETCH_TIMEOUT_MS = 6000;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const THREADS_ICON_PATH = 'M12.186 24h-.007c-3.581-.024-6.334-1.205-8.184-3.509C2.35 18.44 1.5 15.586 1.472 12.01v-.017c.03-3.579.879-6.43 2.525-8.482C5.845 1.205 8.6.024 12.18 0h.014c2.746.02 5.043.725 6.826 2.098c1.677 1.29 2.858 3.13 3.509 5.467l-2.04.569c-1.104-3.96-3.898-5.984-8.304-6.015c-2.91.022-5.11.936-6.54 2.717C4.307 6.504 3.616 8.914 3.589 12c.027 3.086.718 5.496 2.057 7.164c1.43 1.783 3.631 2.698 6.54 2.717c2.623-.02 4.358-.631 5.8-2.045c1.647-1.613 1.618-3.593 1.09-4.798c-.31-.71-.873-1.3-1.634-1.75c-.192 1.352-.622 2.446-1.284 3.272c-.886 1.102-2.14 1.704-3.73 1.79-1.202.065-2.361-.218-3.259-.801c-1.063-.689-1.685-1.74-1.752-2.964c-.065-1.19.408-2.285 1.33-3.082c.88-.76 2.119-1.207 3.583-1.291a14 14 0 0 1 3.02.142c-.126-.742-.375-1.332-.75-1.757c-.513-.586-1.308-.883-2.359-.89h-.029c-.844 0-1.992.232-2.721 1.32l-1.757-1.18c.98-1.454 2.568-2.256 4.478-2.256h.044c3.194.02 5.097 1.975 5.287 5.388q.163.07.321.142c1.49.7 2.58 1.761 3.154 3.07c.797 1.82.871 4.79-1.548 7.158c-1.85 1.81-4.094 2.628-7.277 2.65Zm1.003-11.69q-.362 0-.739.021c-1.836.103-2.98.946-2.916 2.143c.067 1.256 1.452 1.839 2.784 1.767c1.224-.065 2.818-.543 3.086-3.71a10.5 10.5 0 0 0-2.215-.221';

  function createThreadsIcon() {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'home-pulse-threads-icon');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '13');
    svg.setAttribute('height', '13');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('fill', 'currentColor');
    path.setAttribute('d', THREADS_ICON_PATH);
    svg.appendChild(path);
    return svg;
  }

  function createExternalArrowIcon() {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'home-pulse-ext-icon');
    svg.setAttribute('viewBox', '0 0 12 12');
    svg.setAttribute('width', '11');
    svg.setAttribute('height', '11');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.35');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    path.setAttribute('d', 'M3.25 8.75L8.75 3.25M4.25 3.25h4.5v4.5');
    svg.appendChild(path);
    return svg;
  }

  function isSafeThreadsUrl(raw) {
    if (typeof raw !== 'string') return false;
    try {
      const u = new URL(raw);
      return u.protocol === 'https:' &&
        (u.hostname === 'www.threads.net' ||
         u.hostname === 'threads.net' ||
         u.hostname === 'www.threads.com' ||
         u.hostname === 'threads.com');
    } catch (e) {
      return false;
    }
  }

  function formatThreadDate(isoStr) {
    if (!isoStr) return { label: '', iso: '' };
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return { label: '', iso: '' };
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const nowYear = new Date().getFullYear();
    return {
      label: y === nowYear ? `${m}.${day}` : `${y}.${m}`,
      iso: `${y}-${m}-${day}`
    };
  }

  function readSessionCache() {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.data || !Array.isArray(parsed.data.items)) return null;
      if ((Number(parsed.data.schemaVersion) || 1) < EXPECTED_SCHEMA) return null;
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function writeSessionCache(data) {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ ts: Date.now(), data }));
    } catch (e) {
      // ignore storage quota or privacy restrictions
    }
  }

  function renderThreads(container, data) {
    const items = data && Array.isArray(data.items)
      ? data.items.filter((it) => it && typeof it.text === 'string' && it.text.trim() && isSafeThreadsUrl(it.permalink)).slice(0, 3)
      : [];

    if (!items.length) {
      container.hidden = true;
      return;
    }

    const frag = document.createDocumentFragment();

    const head = document.createElement('div');
    head.className = 'home-pulse-head';

    const kicker = document.createElement('span');
    kicker.className = 'home-pulse-kicker';
    kicker.appendChild(createThreadsIcon());
    kicker.appendChild(document.createTextNode('Threads想法'));
    head.appendChild(kicker);

    const profile = data.profile;
    if (profile && typeof profile.username === 'string' && profile.username && isSafeThreadsUrl(profile.url)) {
      const more = document.createElement('a');
      more.className = 'home-pulse-more';
      more.href = profile.url;
      more.target = '_blank';
      more.rel = 'noopener noreferrer';
      more.textContent = `@${profile.username}`;
      const arrow = document.createElement('span');
      arrow.className = 'home-pulse-arrow is-external';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.appendChild(createExternalArrowIcon());
      more.appendChild(arrow);
      head.appendChild(more);
    }

    frag.appendChild(head);

    const list = document.createElement('ul');
    list.className = 'home-pulse-list home-pulse-threads-list';

    items.forEach((item) => {
      const li = document.createElement('li');
      const link = document.createElement('a');
      link.className = 'home-pulse-row home-pulse-thread-row';
      link.href = item.permalink;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';

      const textWrap = document.createElement('span');
      textWrap.className = 'home-pulse-thread-text';
      textWrap.textContent = item.text;

      if (item.hasMedia || item.isQuote) {
        const badge = document.createElement('span');
        badge.className = 'home-pulse-thread-badge';
        badge.textContent = item.hasMedia ? '图' : '引';
        textWrap.appendChild(badge);
      }

      link.appendChild(textWrap);

      const dateInfo = formatThreadDate(item.timestamp);
      if (dateInfo.label) {
        const timeEl = document.createElement('time');
        timeEl.className = 'home-pulse-date home-pulse-thread-date';
        timeEl.dateTime = dateInfo.iso;
        timeEl.textContent = dateInfo.label;
        link.appendChild(timeEl);
      }

      li.appendChild(link);
      list.appendChild(li);
    });

    frag.appendChild(list);

    container.textContent = '';
    container.appendChild(frag);
    container.hidden = false;
    requestAnimationFrame(() => {
      container.classList.add('is-ready');
    });
  }

  function fetchThreads(container, endpoint, forceReload) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS) : null;

    fetch(endpoint, {
      method: 'GET',
      credentials: 'omit',
      cache: forceReload ? 'reload' : 'default',
      headers: { 'Accept': 'application/json' },
      signal: controller ? controller.signal : undefined
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || !Array.isArray(data.items)) return;
        if (!forceReload && (Number(data.schemaVersion) || 1) < EXPECTED_SCHEMA) {
          fetchThreads(container, endpoint, true);
          return;
        }
        writeSessionCache(data);
        renderThreads(container, data);
      })
      .catch(() => {
        // 接口未配置或离线时静默保持隐藏
      })
      .finally(() => {
        if (timer) clearTimeout(timer);
      });
  }

  function initHomeThreads() {
    const container = document.getElementById('home-pulse-threads');
    if (!container) return;
    const endpoint = container.dataset.endpoint;
    if (!endpoint) return;

    const cached = readSessionCache();
    if (cached) {
      renderThreads(container, cached.data);
      if (Date.now() - cached.ts < CLIENT_CACHE_TTL_MS) {
        return;
      }
    }

    fetchThreads(container, endpoint);
  }

  function boot() {
    if (document.prerendering) {
      document.addEventListener('prerenderingchange', initHomeThreads, { once: true });
    } else {
      initHomeThreads();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
