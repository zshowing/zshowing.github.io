/**
 * jon.observer 免登录「喜欢」计数 Worker（Cloudflare Workers + KV）
 *
 * 接口：
 *   GET  /health               -> { ok: true }
 *   GET  /likes?slug=/blog/... -> { slug, count }
 *   POST /likes                -> body: { slug, delta: 1 | -1 } -> { slug, count }
 *
 * 隐私与防刷：
 *   - 仅保存各页面计数与当日单向 SHA-256 哈希限流键（24h 自动过期），不存储任何原始 IP 或个人标识。
 *   - 严格校验 Origin 白名单、合法路径格式与请求体大小上限（512 B）。
 */

const SLUG_PATTERN = /^\/(blog|thought|project|photo)\/[a-zA-Z0-9._~/%-]{1,180}\/?$/;
const MAX_BODY_BYTES = 512;
const DAILY_TOGGLE_LIMIT = 8;
const DEFAULT_ALLOWED_ORIGINS = [
  'https://jon.observer',
  'http://127.0.0.1:4000',
  'http://localhost:4000'
];

function getAllowedOrigins(env) {
  if (env && typeof env.ALLOWED_ORIGINS === 'string' && env.ALLOWED_ORIGINS.trim()) {
    return env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return DEFAULT_ALLOWED_ORIGINS;
}

function buildCorsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = getAllowedOrigins(env);
  const headers = new Headers({
    'Vary': 'Origin',
    'Cache-Control': 'no-store',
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = buildCorsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    if (url.pathname === '/health' && request.method === 'GET') {
      return jsonResponse({ ok: true }, 200, headers);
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
  }
};
