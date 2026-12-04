/**
 * Try-on proxy — the only place that knows the FASHN API key.
 *
 * Written against web-standard Request/Response with zero dependencies, so the same handler runs as
 * a Cloudflare Worker (worker.mjs) or under plain Node 18+ (node.mjs).
 *
 *   GET  /health          -> { ok: true }
 *   POST /v1/tryon        { modelImage, garmentImage, category } -> 202 { id }
 *   GET  /v1/tryon/:id    -> { status: 'pending' | 'completed' | 'failed', output?: string[], error?: string }
 *
 * env: FASHN_API_KEY (required), RATE_LIMIT_PER_MINUTE (default 6), DAILY_LIMIT (default 100),
 *      ALLOWED_ORIGIN (optional, CORS for web).
 *
 * Usage limits (the only thing standing between a leaked proxy URL and the FASHN bill):
 *   - per client IP, per minute  -> 429 rate_limited
 *   - all clients, per UTC day   -> 429 daily_limit_reached
 * Counters live in `context.store` ({ get(key), put(key, value, { expirationTtl }) } — the Cloudflare KV
 * interface) so they are shared by every Worker isolate. Without a store they fall back to this
 * process's memory, which is fine for local Node but NOT shared across isolates.
 * KV is eventually consistent and not atomic, so a burst of concurrent requests can overshoot a limit
 * slightly; set a hard spend cap in the FASHN dashboard as the backstop.
 * If the store fails, submissions are refused (503) rather than let through uncounted.
 */

const FASHN_BASE_URL = 'https://api.fashn.ai/v1';
const MODEL_NAME = 'tryon-v1.6';
const MAX_BODY_BYTES = 15 * 1024 * 1024;
const DEFAULT_RATE_LIMIT_PER_MINUTE = 6;
const DEFAULT_DAILY_LIMIT = 100;
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const JOB_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const DATA_URL_PATTERN = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]/;
const HTTPS_URL_PATTERN = /^https:\/\/[^\s/?#]+\.[^\s/?#]+\S*$/;

/** App category -> FASHN category. Anything else falls back to FASHN's auto-detection. */
const CATEGORY_MAP = { tops: 'tops', bottoms: 'bottoms', dresses: 'one-pieces', outerwear: 'tops' };

function isImageRef(value) {
  if (typeof value !== 'string') return false;
  return DATA_URL_PATTERN.test(value) || (value.length <= 2048 && HTTPS_URL_PATTERN.test(value));
}

/** FASHN reports errors either as a string or as { name, message }. */
function errorMessage(error) {
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object') {
    if (typeof error.message === 'string') return error.message;
    if (typeof error.name === 'string') return error.name;
  }
  return undefined;
}

function corsHeaders(request, env) {
  const allowed = env.ALLOWED_ORIGIN;
  if (!allowed) return {};
  const origin = request.headers.get('origin');
  if (allowed !== '*' && origin !== allowed) return {};
  return {
    'access-control-allow-origin': allowed,
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
    vary: 'origin',
  };
}

export function createHandler({ fetchImpl = (...args) => fetch(...args), now = () => Date.now() } = {}) {
  /** Fallback counter store for when no shared store is supplied (local Node). Same interface as KV. */
  const memory = new Map();
  const memoryStore = {
    async get(key) {
      const entry = memory.get(key);
      if (!entry) return null;
      if (entry.expiresAt <= now()) {
        memory.delete(key);
        return null;
      }
      return entry.value;
    },
    async put(key, value, { expirationTtl }) {
      if (memory.size > 10_000) memory.clear();
      memory.set(key, { value, expiresAt: now() + expirationTtl * 1000 });
    },
  };

  /**
   * Fixed-window counter: counts one use of `key` unless that would exceed `limit`.
   * @returns {Promise<boolean>} true when the use was counted, false when the limit is already reached.
   */
  async function consume(store, key, limit, ttlSeconds) {
    const used = Number(await store.get(key)) || 0;
    if (used >= limit) return false;
    await store.put(key, String(used + 1), { expirationTtl: ttlSeconds });
    return true;
  }

  function positiveInt(value, fallback) {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
  }

  async function submit(request, env, apiKey, context, reply) {
    if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) {
      return reply({ error: 'payload_too_large' }, 413);
    }
    const store = context.store ?? memoryStore;
    const perMinute = positiveInt(env.RATE_LIMIT_PER_MINUTE, DEFAULT_RATE_LIMIT_PER_MINUTE);
    const perDay = positiveInt(env.DAILY_LIMIT, DEFAULT_DAILY_LIMIT);
    const minuteKey = `rl:${context.clientIp ?? 'unknown'}:${Math.floor(now() / MINUTE_MS)}`;
    const dayKey = `day:${Math.floor(now() / DAY_MS)}`;

    try {
      if (!(await consume(store, minuteKey, perMinute, 120))) return reply({ error: 'rate_limited' }, 429);
    } catch {
      return reply({ error: 'limiter_unavailable' }, 503);
    }

    let body;
    try {
      const text = await request.text();
      if (text.length > MAX_BODY_BYTES) return reply({ error: 'payload_too_large' }, 413);
      body = JSON.parse(text);
    } catch {
      return reply({ error: 'invalid_json' }, 400);
    }
    if (!body || typeof body !== 'object') return reply({ error: 'invalid_json' }, 400);

    const { modelImage, garmentImage, category } = body;
    if (!isImageRef(modelImage) || !isImageRef(garmentImage)) return reply({ error: 'invalid_image' }, 400);
    const fashnCategory = Object.hasOwn(CATEGORY_MAP, category) ? CATEGORY_MAP[category] : 'auto';

    // Counted only for valid requests, and before the paid call, so a failed generation still counts.
    try {
      if (!(await consume(store, dayKey, perDay, 2 * 86_400))) return reply({ error: 'daily_limit_reached' }, 429);
    } catch {
      return reply({ error: 'limiter_unavailable' }, 503);
    }

    let upstream;
    try {
      upstream = await fetchImpl(`${FASHN_BASE_URL}/run`, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          model_name: MODEL_NAME,
          inputs: { model_image: modelImage, garment_image: garmentImage, category: fashnCategory, mode: 'balanced' },
        }),
      });
    } catch {
      return reply({ error: 'upstream_unreachable' }, 502);
    }
    const data = await upstream.json().catch(() => null);
    if (!upstream.ok || typeof data?.id !== 'string') {
      return reply(
        { error: 'upstream_error', upstreamStatus: upstream.status, message: errorMessage(data?.error) },
        upstream.status === 429 ? 429 : 502,
      );
    }
    return reply({ id: data.id }, 202);
  }

  async function status(id, apiKey, reply) {
    if (!JOB_ID_PATTERN.test(id)) return reply({ error: 'invalid_id' }, 400);

    let upstream;
    try {
      upstream = await fetchImpl(`${FASHN_BASE_URL}/status/${id}`, {
        headers: { authorization: `Bearer ${apiKey}` },
      });
    } catch {
      return reply({ error: 'upstream_unreachable' }, 502);
    }
    const data = await upstream.json().catch(() => null);
    if (!upstream.ok || !data || typeof data !== 'object') {
      return reply({ error: 'upstream_error', upstreamStatus: upstream.status }, upstream.status === 404 ? 404 : 502);
    }

    if (data.status === 'completed') {
      const output = Array.isArray(data.output) ? data.output.filter((url) => typeof url === 'string') : [];
      return output.length > 0
        ? reply({ status: 'completed', output })
        : reply({ status: 'failed', error: 'empty_output' });
    }
    if (data.status === 'failed') {
      return reply({ status: 'failed', error: errorMessage(data.error) ?? 'generation_failed' });
    }
    // starting / in_queue / processing
    return reply({ status: 'pending' });
  }

  /**
   * @param {Request} request
   * @param {Record<string, string | undefined>} env
   * @param {{ clientIp?: string, store?: { get(key: string): Promise<string | null>, put(key: string, value: string, options: { expirationTtl: number }): Promise<void> } }} [context]
   * @returns {Promise<Response>}
   */
  return async function handle(request, env = {}, context = {}) {
    const cors = corsHeaders(request, env);
    const reply = (body, statusCode = 200) =>
      new Response(JSON.stringify(body), {
        status: statusCode,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cors },
      });

    try {
      const url = new URL(request.url);
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
      if (request.method === 'GET' && url.pathname === '/health') return reply({ ok: true });

      const isSubmit = request.method === 'POST' && url.pathname === '/v1/tryon';
      const statusMatch = request.method === 'GET' ? /^\/v1\/tryon\/([^/]+)$/.exec(url.pathname) : null;
      if (!isSubmit && !statusMatch) return reply({ error: 'not_found' }, 404);

      const apiKey = env.FASHN_API_KEY;
      if (!apiKey) return reply({ error: 'server_not_configured' }, 500);

      if (isSubmit) return await submit(request, env, apiKey, context, reply);
      return await status(statusMatch[1], apiKey, reply);
    } catch {
      // Never leak internals (or the key) in an error body.
      return reply({ error: 'internal_error' }, 500);
    }
  };
}
