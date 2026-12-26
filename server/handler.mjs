/**
 * 試穿 proxy：唯一知道 FASHN API key 的地方。
 *
 * 以 web 標準的 Request/Response 撰寫、零相依，所以同一個 handler 可以跑在 Cloudflare Worker
 * （worker.mjs）或 Node 20+（node.mjs）。
 *
 *   GET  /health          -> { ok: true, configured: boolean }
 *   POST /v1/tryon        { modelImage, garmentImage, category, requestId? } -> 202 { id }
 *   GET  /v1/submissions/:requestId -> { status: 'pending' } | { status: 'accepted', id }
 *   GET  /v1/tryon/:id    -> { status: 'pending' | 'completed' | 'failed', output?: string[], error?: string }
 *   POST /v1/reports      { id?, reason, comment? } -> 202 { ok: true }
 *
 * env：FASHN_API_KEY（必填）、RATE_LIMIT_PER_MINUTE（預設 6）、PER_IP_DAILY_LIMIT（預設 20）、
 *      DAILY_LIMIT（預設 100）、ALLOWED_ORIGIN（選填，瀏覽器 client 的 CORS）。
 *
 * 用量上限是 proxy 網址外流時唯一能保護 FASHN 帳單的東西：
 *   - 每個 IP 每分鐘     -> 429 rate_limited
 *   - 每個 IP 每個 UTC 日 -> 429 ip_daily_limit_reached
 *   - 全站每個 UTC 日     -> 429 daily_limit_reached
 * 計數交給 `context.limiter`（Worker 上是 Durable Object，所有 isolate 共用）；沒有提供時退回
 * 這個 process 的記憶體，只適合單一 Node process。
 * 計數故障時寧可拒絕（503），也不放行沒有計數的請求。
 */
import { isDirectImageUrl, parsePublicHttpsUrl, resolveProductImage } from './productImage.mjs';
import { createMemoryLimiter, createMemorySubmissions } from './usageCounter.mjs';

const FASHN_BASE_URL = 'https://api.fashn.ai/v1';
const MODEL_NAME = 'tryon-v1.6';
const MAX_BODY_BYTES = 15 * 1024 * 1024;
const MAX_REPORT_BYTES = 16 * 1024;
const MAX_COMMENT_LENGTH = 500;
const DEFAULT_RATE_LIMIT_PER_MINUTE = 6;
const DEFAULT_PER_IP_DAILY_LIMIT = 20;
const DEFAULT_DAILY_LIMIT = 100;
/** App 每 3 秒查詢一次（每人每分鐘 20 次），要容得下同一個 NAT 後的多位使用者。 */
const STATUS_LIMIT_PER_MINUTE = 300;
/** KV 免費方案每天只能寫入 1,000 次，沒有上限時垃圾回報會擠掉真正的回報。 */
const REPORT_PER_IP_DAILY_LIMIT = 10;
const REPORT_DAILY_LIMIT = 100;
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const MINUTE_COUNTER_TTL = 120;
const DAY_COUNTER_TTL = 2 * 86_400;
const REPORT_TTL = 90 * 86_400;
const JOB_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
/** 知道 requestId 就查得到試穿編號，所以要求夠長（App 用隨機 UUID）。 */
const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{32,64}$/;
const DATA_URL_PATTERN = /^data:image\/(?:jpeg|png|webp);base64,/;
/** FASHN 的錯誤名稱是單一識別字；其他形狀可能夾帶網址等內容，不能寫進紀錄。 */
const ERROR_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const REPORT_REASONS = new Set(['inappropriate', 'wrong_body', 'offensive', 'other']);

/** App 分類 -> FASHN 分類；其他值交給 FASHN 自動判斷。 */
const CATEGORY_MAP = { tops: 'tops', bottoms: 'bottoms', dresses: 'one-pieces', outerwear: 'tops' };

/** 檢查解碼後的檔頭。只解碼開頭 12 bytes，不為了驗證而處理整張圖。 */
function hasImageSignature(base64) {
  let head;
  try {
    head = atob(base64.slice(0, 16));
  } catch {
    return false;
  }
  return (
    head.startsWith('\xff\xd8\xff') ||
    head.startsWith('\x89PNG\r\n\x1a\n') ||
    (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP')
  );
}

/** @returns {string | URL | null} data URL 原樣、網址轉成 URL；不合格則為 null。 */
function parseImageRef(value) {
  if (typeof value !== 'string') return null;
  const prefix = DATA_URL_PATTERN.exec(value)?.[0];
  if (prefix) return hasImageSignature(value.slice(prefix.length, prefix.length + 16)) ? value : null;
  return parsePublicHttpsUrl(value);
}

/**
 * 限流用的 client 識別。一般用戶拿到的是整段 IPv6 /64，逐一位址計數等於沒有限制。
 */
function clientKey(ip) {
  if (!ip) return 'unknown';
  if (!ip.includes(':')) return ip;
  // Node 的 dual-stack socket 會把 IPv4 寫成 ::ffff:1.2.3.4。
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  const [head, tail] = ip.split('%')[0].split('::');
  const groups = head ? head.split(':') : [];
  if (tail !== undefined) {
    const rest = tail ? tail.split(':') : [];
    while (groups.length + rest.length < 8) groups.push('0');
    groups.push(...rest);
  }
  return `${groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(':')}::/64`;
}

function errorName(error) {
  const name = error && typeof error === 'object' ? error.name : error;
  return typeof name === 'string' && ERROR_NAME_PATTERN.test(name) ? name : undefined;
}

/** 只記錯誤碼與名稱：紀錄不得含圖片、金鑰、IP 或網址。 */
function logFailure(code, { upstreamStatus, upstreamError } = {}) {
  console.error(JSON.stringify({ code, upstreamStatus, upstreamError }));
}

/** 把 FASHN 送出階段的錯誤分成「要 owner 處理」與「稍後再試」。 */
function classifyUpstreamError(status, name) {
  if (status === 401 || status === 403) return ['upstream_auth', 500];
  // FASHN 額度用完也是回 429，只能靠名稱分辨。
  if (status === 402 || name === 'OutOfCredits') return ['out_of_credits', 503];
  if (status === 429) return ['upstream_busy', 429];
  return ['upstream_error', 502];
}

function positiveInt(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/** FASHN 的錯誤可能是字串，也可能是 { name, message }。 */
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

export function createHandler({
  fetchImpl = (...args) => fetch(...args),
  now = () => Date.now(),
} = {}) {
  const memoryLimiter = createMemoryLimiter(now);
  const memorySubmissions = createMemorySubmissions(now);
  /** 查詢狀態與回報的每分鐘次數不影響花費，只在這個 isolate 的記憶體計數，省下 Durable Object 呼叫。 */
  const localLimiter = createMemoryLimiter(now);

  function minuteLimit(scope, client, limit) {
    const key = `${scope}:${client}:${Math.floor(now() / MINUTE_MS)}`;
    return { key, limit, ttl: MINUTE_COUNTER_TTL, code: 'rate_limited' };
  }

  /** 個人與全站的每日上限；`prefix` 區分不同的計數。 */
  function dayLimits(prefix, client, perIp, total) {
    const day = Math.floor(now() / DAY_MS);
    return [
      { key: `${prefix}ipday:${client}:${day}`, limit: perIp, ttl: DAY_COUNTER_TTL, code: 'ip_daily_limit_reached' },
      { key: `${prefix}day:${day}`, limit: total, ttl: DAY_COUNTER_TTL, code: 'daily_limit_reached' },
    ];
  }

  async function submit(request, env, apiKey, { limiter, submissions, client }, reply, fail) {
    if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return fail('payload_too_large', 413);

    const perMinute = positiveInt(env.RATE_LIMIT_PER_MINUTE, DEFAULT_RATE_LIMIT_PER_MINUTE);
    try {
      const limited = await limiter.consume([minuteLimit('rl', client, perMinute)]);
      if (limited) return fail(limited, 429);
    } catch {
      return fail('limiter_unavailable', 503);
    }

    let body;
    try {
      const text = await request.text();
      if (text.length > MAX_BODY_BYTES) return fail('payload_too_large', 413);
      body = JSON.parse(text);
    } catch {
      return fail('invalid_json', 400);
    }
    if (!body || typeof body !== 'object') return fail('invalid_json', 400);

    const modelImage = parseImageRef(body.modelImage);
    let garmentImage = parseImageRef(body.garmentImage);
    if (!modelImage || !garmentImage) return fail('invalid_image', 400);
    const requestId = body.requestId ?? null;
    if (requestId !== null && !(typeof requestId === 'string' && REQUEST_ID_PATTERN.test(requestId))) {
      return fail('invalid_request_id', 400);
    }
    const generate = () => startGeneration(env, apiKey, { modelImage, garmentImage, category: body.category }, { limiter, client }, fail);
    if (requestId === null) {
      const { id, failure } = await generate();
      return failure ?? reply({ id }, 202);
    }

    try {
      const existing = await submissions.claim(requestId);
      if (existing) return existing.jobId ? reply({ id: existing.jobId }, 202) : fail('submission_pending', 409);
    } catch {
      return fail('limiter_unavailable', 503);
    }
    let id = null;
    try {
      const result = await generate();
      id = result.id ?? null;
      return result.failure ?? reply({ id }, 202);
    } finally {
      // 登記失敗不影響這次的結果：App 已經拿到編號，或拿到明確的錯誤。
      await submissions.settle(requestId, id).catch(() => logFailure('submission_not_settled'));
    }
  }

  /** 檢查每日上限並呼叫付費的 FASHN。回傳 { id } 或 { failure: Response }。 */
  async function startGeneration(env, apiKey, input, { limiter, client }, fail) {
    const { modelImage } = input;
    let { garmentImage } = input;
    if (garmentImage instanceof URL && !isDirectImageUrl(garmentImage)) {
      garmentImage = await resolveProductImage(fetchImpl, garmentImage);
      if (!garmentImage) return { failure: fail('no_product_image', 422) };
    }
    const category = Object.hasOwn(CATEGORY_MAP, input.category) ? CATEGORY_MAP[input.category] : 'auto';

    // 只計有效的請求，而且在付費呼叫之前計，所以生成失敗也會算一次。
    const perIp = positiveInt(env.PER_IP_DAILY_LIMIT, DEFAULT_PER_IP_DAILY_LIMIT);
    const total = positiveInt(env.DAILY_LIMIT, DEFAULT_DAILY_LIMIT);
    try {
      const limited = await limiter.consume(dayLimits('', client, perIp, total));
      if (limited) return { failure: fail(limited, 429) };
    } catch {
      return { failure: fail('limiter_unavailable', 503) };
    }

    let upstream;
    try {
      upstream = await fetchImpl(`${FASHN_BASE_URL}/run`, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          model_name: MODEL_NAME,
          // URL 物件序列化後就是正規化的網址字串。
          inputs: { model_image: modelImage, garment_image: garmentImage, category, mode: 'balanced' },
        }),
      });
    } catch {
      return { failure: fail('upstream_unreachable', 502) };
    }
    const data = await upstream.json().catch(() => null);
    if (!upstream.ok || typeof data?.id !== 'string') {
      const upstreamError = errorName(data?.error);
      const [code, statusCode] = classifyUpstreamError(upstream.status, upstreamError);
      return {
        failure: fail(code, statusCode, {
          upstreamStatus: upstream.status,
          upstreamError,
          message: errorMessage(data?.error),
        }),
      };
    }
    return { id: data.id };
  }

  /** App 送出後沒收到回應時，用 requestId 查這次試穿有沒有成立。 */
  async function submissionStatus(requestId, { submissions, client }, reply, fail) {
    const limited = await localLimiter.consume([minuteLimit('status', client, STATUS_LIMIT_PER_MINUTE)]);
    if (limited) return fail(limited, 429);
    if (!REQUEST_ID_PATTERN.test(requestId)) return fail('invalid_request_id', 400);
    let found;
    try {
      found = await submissions.find(requestId);
    } catch {
      return fail('limiter_unavailable', 503);
    }
    // App 只把這個錯誤碼當成「確定沒有付費」，其他錯誤都會再查。
    if (!found) return reply({ error: 'unknown_submission' }, 404);
    return reply(found.jobId ? { status: 'accepted', id: found.jobId } : { status: 'pending' });
  }

  async function report(request, env, { limiter, reports, client }, reply, fail) {
    if (Number(request.headers.get('content-length') ?? 0) > MAX_REPORT_BYTES) return fail('invalid_report', 400);

    const perMinute = positiveInt(env.RATE_LIMIT_PER_MINUTE, DEFAULT_RATE_LIMIT_PER_MINUTE);
    const limitedLocally = await localLimiter.consume([minuteLimit('report', client, perMinute)]);
    if (limitedLocally) return fail(limitedLocally, 429);

    const body = await request.json().catch(() => null);
    const id = body?.id ?? undefined;
    const comment = body?.comment ?? undefined;
    if (
      !REPORT_REASONS.has(body?.reason) ||
      (id !== undefined && !(typeof id === 'string' && JOB_ID_PATTERN.test(id))) ||
      (comment !== undefined && !(typeof comment === 'string' && comment.length <= MAX_COMMENT_LENGTH))
    ) {
      return fail('invalid_report', 400);
    }

    const key = `report:${new Date(now()).toISOString()}:${crypto.randomUUID()}`;
    const value = JSON.stringify({ id, reason: body.reason, comment: comment?.trim() || undefined });
    try {
      const limited = await limiter.consume(dayLimits('report-', client, REPORT_PER_IP_DAILY_LIMIT, REPORT_DAILY_LIMIT));
      if (limited) return fail(limited, 429);
      await reports.put(key, value, { expirationTtl: REPORT_TTL });
    } catch {
      return fail('limiter_unavailable', 503);
    }
    return reply({ ok: true }, 202);
  }

  async function status(id, apiKey, { client }, reply, fail) {
    const limited = await localLimiter.consume([minuteLimit('status', client, STATUS_LIMIT_PER_MINUTE)]);
    if (limited) return fail(limited, 429);
    if (!JOB_ID_PATTERN.test(id)) return fail('invalid_id', 400);

    let upstream;
    try {
      upstream = await fetchImpl(`${FASHN_BASE_URL}/status/${id}`, {
        headers: { authorization: `Bearer ${apiKey}` },
      });
    } catch {
      return fail('upstream_unreachable', 502);
    }
    const data = await upstream.json().catch(() => null);
    if (!upstream.ok || !data || typeof data !== 'object') {
      // 部署 workflow 靠這裡的 upstreamStatus（404／401）判斷金鑰是否有效。
      return fail('upstream_error', upstream.status === 404 ? 404 : 502, {
        upstreamStatus: upstream.status,
        upstreamError: errorName(data?.error),
      });
    }

    if (data.status === 'completed') {
      const output = Array.isArray(data.output) ? data.output.filter((url) => typeof url === 'string') : [];
      if (output.length > 0) return reply({ status: 'completed', output });
      logFailure('empty_output');
      return reply({ status: 'failed', error: 'empty_output' });
    }
    if (data.status === 'failed') {
      logFailure('generation_failed', { upstreamError: errorName(data.error) });
      return reply({ status: 'failed', error: errorMessage(data.error) ?? 'generation_failed' });
    }
    // starting / in_queue / processing
    return reply({ status: 'pending' });
  }

  /**
   * @param {Request} request
   * @param {Record<string, string | undefined>} env
   * @param {{ clientIp?: string, limiter?: Pick<ReturnType<typeof createMemoryLimiter>, 'consume'>, submissions?: ReturnType<typeof createMemorySubmissions>, reports?: { put(key: string, value: string, options: { expirationTtl: number }): Promise<void> } }} [context]
   * @returns {Promise<Response>}
   */
  return async function handle(request, env = {}, context = {}) {
    const cors = corsHeaders(request, env);
    const reply = (body, statusCode = 200) =>
      new Response(JSON.stringify(body), {
        status: statusCode,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cors },
      });
    const fail = (code, statusCode, { upstreamStatus, upstreamError, message } = {}) => {
      logFailure(code, { upstreamStatus, upstreamError });
      return reply({ error: code, upstreamStatus, message }, statusCode);
    };

    try {
      const url = new URL(request.url);
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
      if (request.method === 'GET' && url.pathname === '/health') {
        return reply({ ok: true, configured: Boolean(env.FASHN_API_KEY) });
      }

      const caller = {
        limiter: context.limiter ?? memoryLimiter,
        submissions: context.submissions ?? memorySubmissions,
        reports: context.reports,
        client: clientKey(context.clientIp),
      };
      if (request.method === 'POST' && url.pathname === '/v1/reports') {
        return await report(request, env, caller, reply, fail);
      }

      const submissionMatch = request.method === 'GET' ? /^\/v1\/submissions\/([^/]+)$/.exec(url.pathname) : null;
      if (submissionMatch) return await submissionStatus(submissionMatch[1], caller, reply, fail);

      const isSubmit = request.method === 'POST' && url.pathname === '/v1/tryon';
      const statusMatch = request.method === 'GET' ? /^\/v1\/tryon\/([^/]+)$/.exec(url.pathname) : null;
      if (!isSubmit && !statusMatch) return reply({ error: 'not_found' }, 404);

      const apiKey = env.FASHN_API_KEY;
      if (!apiKey) return fail('server_not_configured', 500);

      if (isSubmit) return await submit(request, env, apiKey, caller, reply, fail);
      return await status(statusMatch[1], apiKey, caller, reply, fail);
    } catch {
      // 錯誤內容可能帶有內部細節或金鑰，不能回給 client，也不寫進紀錄。
      return fail('internal_error', 500);
    }
  };
}
