/**
 * jon.observer 边缘 API Worker（Cloudflare Workers + KV）
 *
 * 接口：
 *   GET  /health               -> { ok: true, likes: boolean, threads: boolean }
 *   GET  /likes?slug=/blog/... -> { slug, count }
 *   POST /likes                -> body: { slug, delta: 1 | -1 } -> { slug, count }
 *   GET  /threads              -> { configured, profile, items: [...], updatedAt }
 *
 * 定时任务（Cron Trigger，推荐每 30 分钟）：
 *   - 拉取 Meta 官方 Threads API 最新 3 条原创想法并写入 KV 缓存（内容未变化不写 KV，节省额度）。
 *   - 长效 Access Token 每 15 天自动调用 refresh_access_token 滚续 60 天有效期。
 *   - 若未配置 Cron，GET /threads 亦内置 SWR 后台刷新 + 60s 互斥锁兜底。
 *
 * 隐私与安全：
 *   - 点赞仅保存页面计数与当日单向 SHA-256 哈希限流键（24h 过期），不存储原始 IP。
 *   - Threads Access Token 仅存于 Worker Secret / KV，绝不暴露到前端或日志中。
 */

const SLUG_PATTERN = /^\/(blog|thought|project|photo)\/[a-zA-Z0-9._~/%-]{1,180}\/?$/;
const MAX_BODY_BYTES = 512;
const DAILY_TOGGLE_LIMIT = 8;
const DEFAULT_ALLOWED_ORIGINS = [
  'https://jon.observer',
  'http://127.0.0.1:4000',
  'http://localhost:4000'
];

const THREADS_GRAPH_BASE = 'https://graph.threads.net';
const THREADS_CACHE_KEY = 'threads:cache';
const THREADS_TOKEN_KEY = 'threads:token';
const THREADS_LOCK_KEY = 'threads:sync_lock';
const THREADS_CACHE_MAX_AGE_MS = 30 * 60 * 1000;
const THREADS_REFRESH_INTERVAL_MS = 15 * 24 * 60 * 60 * 1000;
const THREADS_MAX_ITEMS = 3;
const THREADS_CACHE_SCHEMA_VERSION = 2;
const THREADS_FETCH_TIMEOUT_MS = 8000;

function getAllowedOrigins(env) {
  if (env && typeof env.ALLOWED_ORIGINS === 'string' && env.ALLOWED_ORIGINS.trim()) {
    return env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return DEFAULT_ALLOWED_ORIGINS;
}

function buildCorsHeaders(request, env, cacheControl) {
  const origin = request.headers.get('Origin') || '';
  const allowed = getAllowedOrigins(env);
  const headers = new Headers({
    'Vary': 'Origin',
    'Cache-Control': cacheControl || 'no-store',
    'Content-Type': 'application/json; charset=utf-8'
  });

  if (origin && allowed.includes(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type');
    headers.set('Access-Control-Max-Age', '86400');
  }
  return headers;
}

function jsonResponse(data, status, headers) {
  return new Response(JSON.stringify(data), { status, headers });
}

function normalizeSlug(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!SLUG_PATTERN.test(trimmed)) return null;
  if (trimmed.includes('..') || trimmed.includes('//')) return null;
  const withoutIndex = trimmed.replace(/\/index\.html$/i, '/');
  return withoutIndex.endsWith('/') ? withoutIndex : `${withoutIndex}/`;
}

async function readBoundedJson(request) {
  const contentLength = Number(request.headers.get('Content-Length') || '0');
  if (contentLength > MAX_BODY_BYTES) {
    return { error: 'Payload too large', status: 413 };
  }

  const reader = request.body ? request.body.getReader() : null;
  if (!reader) {
    return { error: 'Empty body', status: 400 };
  }

  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      return { error: 'Payload too large', status: 413 };
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const text = new TextDecoder().decode(merged);
    return { data: JSON.parse(text) };
  } catch {
    return { error: 'Invalid JSON', status: 400 };
  }
}

async function sha256Hex(input) {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function checkAndBumpRateLimit(request, env, slug) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const day = new Date().toISOString().slice(0, 10);
  const salt = env.RATE_SALT || 'jon-observer-likes-v1';
  const hash = await sha256Hex(`${day}|${salt}|${ip}|${slug}`);
  const rlKey = `rl:${day}:${hash.slice(0, 24)}`;

  const current = parseInt((await env.LIKES_KV.get(rlKey)) || '0', 10) || 0;
  if (current >= DAILY_TOGGLE_LIMIT) {
    return { allowed: false };
  }

  await env.LIKES_KV.put(rlKey, String(current + 1), { expirationTtl: 86400 });
  return { allowed: true };
}

/* ==========================================================================
   Threads 官方 API 同步与长效 Token 自动续期
   ========================================================================== */

function cleanThreadText(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function isSafeThreadsPermalink(raw) {
  if (typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' &&
      (parsed.hostname === 'www.threads.net' ||
       parsed.hostname === 'threads.net' ||
       parsed.hostname === 'www.threads.com' ||
       parsed.hostname === 'threads.com');
  } catch {
    return false;
  }
}

async function fetchJsonWithTimeout(url) {
  const res = await fetch(url, {
    headers: { 'Accept': 'application/json' },
    signal: AbortSignal.timeout(THREADS_FETCH_TIMEOUT_MS)
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { ok: res.ok, status: res.status, body };
}

async function resolveThreadsToken(env) {
  const seed = typeof env.THREADS_ACCESS_TOKEN === 'string' ? env.THREADS_ACCESS_TOKEN.trim() : '';
  if (!seed) return null;

  const seedHash = (await sha256Hex(seed)).slice(0, 16);
  let stored = null;
  try {
    stored = await env.THREADS_KV.get(THREADS_TOKEN_KEY, { type: 'json' });
  } catch {
    stored = null;
  }

  // 若后台更新了 THREADS_ACCESS_TOKEN Secret，seedHash 变化会自动切换并重置滚动续期状态
  if (!stored || !stored.accessToken || stored.seedHash !== seedHash) {
    const initial = {
      accessToken: seed,
      seedHash,
      refreshedAt: Date.now(),
      expiresAt: Date.now() + 60 * 24 * 60 * 60 * 1000
    };
    await env.THREADS_KV.put(THREADS_TOKEN_KEY, JSON.stringify(initial));
    return initial;
  }

  return stored;
}

async function maybeRefreshThreadsToken(env, tokenState) {
  if (!tokenState || !tokenState.accessToken) return tokenState;
  const now = Date.now();
  const lastRefresh = Number(tokenState.refreshedAt) || 0;
  if (now - lastRefresh < THREADS_REFRESH_INTERVAL_MS) {
    return tokenState;
  }

  const refreshUrl = new URL(`${THREADS_GRAPH_BASE}/refresh_access_token`);
  refreshUrl.searchParams.set('grant_type', 'th_refresh_token');
  refreshUrl.searchParams.set('access_token', tokenState.accessToken);

  const res = await fetchJsonWithTimeout(refreshUrl.toString());
  if (!res.ok || !res.body || !res.body.access_token) {
    console.error(JSON.stringify({
      message: 'threads token refresh failed',
      status: res.status,
      errorCode: res.body && res.body.error ? res.body.error.code : null
    }));
    return tokenState;
  }

  const expiresInSec = Number(res.body.expires_in) || 60 * 24 * 60 * 60;
  const nextState = {
    accessToken: res.body.access_token,
    seedHash: tokenState.seedHash,
    refreshedAt: now,
    expiresAt: now + expiresInSec * 1000
  };
  await env.THREADS_KV.put(THREADS_TOKEN_KEY, JSON.stringify(nextState));
  console.log(JSON.stringify({ message: 'threads token refreshed', expiresInSec }));
  return nextState;
}

async function syncThreads(env) {
  if (!env || !env.THREADS_KV) return null;
  let tokenState = await resolveThreadsToken(env);
  if (!tokenState) return null;

  tokenState = await maybeRefreshThreadsToken(env, tokenState);

  let existingCache = null;
  try {
    existingCache = await env.THREADS_KV.get(THREADS_CACHE_KEY, { type: 'json' });
  } catch {
    existingCache = null;
  }

  const configuredUsername = typeof env.THREADS_USERNAME === 'string'
    ? env.THREADS_USERNAME.trim().replace(/^@/, '')
    : '';
  let username = configuredUsername;

  if (!username) {
    const meUrl = new URL(`${THREADS_GRAPH_BASE}/v1.0/me`);
    meUrl.searchParams.set('fields', 'id,username');
    meUrl.searchParams.set('access_token', tokenState.accessToken);
    const meRes = await fetchJsonWithTimeout(meUrl.toString());
    if (meRes.ok && meRes.body && typeof meRes.body.username === 'string') {
      username = meRes.body.username.trim().replace(/^@/, '');
    }
  }

  if (!username && existingCache && existingCache.profile && existingCache.profile.username) {
    username = existingCache.profile.username;
  }

  const threadsUrl = new URL(`${THREADS_GRAPH_BASE}/v1.0/me/threads`);
  threadsUrl.searchParams.set('fields', 'id,text,timestamp,permalink,media_type,is_quote_post,is_reply');
  threadsUrl.searchParams.set('limit', '15');
  threadsUrl.searchParams.set('access_token', tokenState.accessToken);

  const listRes = await fetchJsonWithTimeout(threadsUrl.toString());
  if (!listRes.ok || !listRes.body || !Array.isArray(listRes.body.data)) {
    console.error(JSON.stringify({
      message: 'threads fetch failed',
      status: listRes.status,
      errorCode: listRes.body && listRes.body.error ? listRes.body.error.code : null
    }));
    return existingCache;
  }

  const items = [];
  for (const raw of listRes.body.data) {
    if (!raw || raw.is_reply === true) continue;
    if (raw.media_type === 'REPOST_FACADE') continue;
    const text = cleanThreadText(raw.text);
    if (!text) continue;
    const permalink = isSafeThreadsPermalink(raw.permalink)
      ? raw.permalink
      : (username ? `https://www.threads.net/@${encodeURIComponent(username)}` : '');
    if (!permalink) continue;

    const mediaType = typeof raw.media_type === 'string' ? raw.media_type : 'TEXT_POST';
    items.push({
      id: String(raw.id || ''),
      text,
      timestamp: typeof raw.timestamp === 'string' ? raw.timestamp : '',
      permalink,
      hasMedia: mediaType === 'IMAGE' || mediaType === 'VIDEO' || mediaType === 'CAROUSEL_ALBUM',
      isQuote: Boolean(raw.is_quote_post)
    });

    if (items.length >= THREADS_MAX_ITEMS) break;
  }

  const profile = username
    ? { username, url: `https://www.threads.net/@${encodeURIComponent(username)}` }
    : null;

  const now = Date.now();
  const payload = {
    schemaVersion: THREADS_CACHE_SCHEMA_VERSION,
    configured: true,
    profile,
    items,
    updatedAt: now
  };

  // 仅当内容或缓存结构变化，或缓存超过 6 小时时写入 KV，最大限度节省免费写入额度
  const prevSig = existingCache ? JSON.stringify({ v: existingCache.schemaVersion || 1, profile: existingCache.profile, items: existingCache.items }) : '';
  const nextSig = JSON.stringify({ v: THREADS_CACHE_SCHEMA_VERSION, profile, items });
  const prevUpdatedAt = existingCache ? Number(existingCache.updatedAt) || 0 : 0;
  if (prevSig !== nextSig || now - prevUpdatedAt > 6 * 60 * 60 * 1000) {
    await env.THREADS_KV.put(THREADS_CACHE_KEY, JSON.stringify(payload));
    console.log(JSON.stringify({ message: 'threads cache updated', count: items.length }));
  }

  return payload;
}

async function syncThreadsWithLock(env) {
  if (!env || !env.THREADS_KV) return null;
  const locked = await env.THREADS_KV.get(THREADS_LOCK_KEY);
  if (locked) return null;
  await env.THREADS_KV.put(THREADS_LOCK_KEY, '1', { expirationTtl: 60 });
  return syncThreads(env);
}

async function handleThreadsGet(request, env, ctx) {
  const headers = buildCorsHeaders(request, env, 'public, max-age=300, stale-while-revalidate=3600');

  if (!env || !env.THREADS_KV) {
    return jsonResponse({ configured: false, profile: null, items: [] }, 200, headers);
  }

  const hasToken = Boolean(typeof env.THREADS_ACCESS_TOKEN === 'string' && env.THREADS_ACCESS_TOKEN.trim());
  let cached = null;
  try {
    cached = await env.THREADS_KV.get(THREADS_CACHE_KEY, { type: 'json' });
  } catch {
    cached = null;
  }

  if (!hasToken) {
    return jsonResponse(cached && Array.isArray(cached.items)
      ? cached
      : { configured: false, profile: null, items: [] }, 200, headers);
  }

  if (!cached || !Array.isArray(cached.items) || cached.schemaVersion !== THREADS_CACHE_SCHEMA_VERSION) {
    const fresh = await syncThreadsWithLock(env);
    return jsonResponse(
      fresh || cached || { configured: true, profile: null, items: [], updatedAt: null },
      200,
      headers
    );
  }

  const ageMs = Date.now() - (Number(cached.updatedAt) || 0);
  if (ageMs > THREADS_CACHE_MAX_AGE_MS && ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(syncThreadsWithLock(env).catch((err) => {
      console.error(JSON.stringify({
        message: 'threads swr sync error',
        error: err instanceof Error ? err.message : String(err)
      }));
    }));
  }

  return jsonResponse(cached, 200, headers);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const headers = buildCorsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    if (url.pathname === '/health' && request.method === 'GET') {
      return jsonResponse({
        ok: true,
        likes: Boolean(env && env.LIKES_KV),
        threads: Boolean(env && env.THREADS_KV && env.THREADS_ACCESS_TOKEN)
      }, 200, headers);
    }

    if (url.pathname === '/threads') {
      if (request.method !== 'GET') {
        return jsonResponse({ error: 'Method not allowed' }, 405, headers);
      }
      try {
        return await handleThreadsGet(request, env, ctx);
      } catch (err) {
        console.error(JSON.stringify({
          message: 'threads endpoint error',
          error: err instanceof Error ? err.message : String(err)
        }));
        return jsonResponse({ configured: true, profile: null, items: [] }, 200, headers);
      }
    }

    if (url.pathname !== '/likes') {
      return jsonResponse({ error: 'Not found' }, 404, headers);
    }

    if (!env || !env.LIKES_KV) {
      console.error(JSON.stringify({ message: 'missing KV binding', binding: 'LIKES_KV' }));
      return jsonResponse({ error: 'Storage not configured' }, 503, headers);
    }

    try {
      if (request.method === 'GET') {
        const slug = normalizeSlug(url.searchParams.get('slug'));
        if (!slug) {
          return jsonResponse({ error: 'Invalid slug' }, 400, headers);
        }

        const raw = await env.LIKES_KV.get(`count:${slug}`);
        const count = Math.max(0, parseInt(raw || '0', 10) || 0);
        return jsonResponse({ slug, count }, 200, headers);
      }

      if (request.method === 'POST') {
        const origin = request.headers.get('Origin') || '';
        const allowed = getAllowedOrigins(env);
        if (!origin || !allowed.includes(origin)) {
          return jsonResponse({ error: 'Forbidden origin' }, 403, headers);
        }

        const parsed = await readBoundedJson(request);
        if (parsed.error) {
          return jsonResponse({ error: parsed.error }, parsed.status, headers);
        }

        const slug = normalizeSlug(parsed.data && parsed.data.slug);
        const delta = parsed.data && parsed.data.delta;
        if (!slug || (delta !== 1 && delta !== -1)) {
          return jsonResponse({ error: 'Invalid slug or delta' }, 400, headers);
        }

        const rl = await checkAndBumpRateLimit(request, env, slug);
        const countKey = `count:${slug}`;
        const current = Math.max(0, parseInt((await env.LIKES_KV.get(countKey)) || '0', 10) || 0);

        if (!rl.allowed) {
          console.log(JSON.stringify({ message: 'rate limited', slug }));
          return jsonResponse({ slug, count: current, rateLimited: true }, 429, headers);
        }

        const next = Math.max(0, current + delta);
        await env.LIKES_KV.put(countKey, String(next));

        console.log(JSON.stringify({ message: 'like updated', slug, delta, count: next }));
        return jsonResponse({ slug, count: next }, 200, headers);
      }

      return jsonResponse({ error: 'Method not allowed' }, 405, headers);
    } catch (err) {
      console.error(JSON.stringify({
        message: 'likes worker error',
        path: url.pathname,
        method: request.method,
        error: err instanceof Error ? err.message : String(err)
      }));
      return jsonResponse({ error: 'Internal error' }, 500, headers);
    }
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      syncThreads(env).catch((err) => {
        console.error(JSON.stringify({
          message: 'threads scheduled sync error',
          cron: event && event.cron ? event.cron : null,
          error: err instanceof Error ? err.message : String(err)
        }));
      })
    );
  }
};
