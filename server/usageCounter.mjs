/**
 * 固定時間窗的用量計數，以及付費請求的登記簿。讀取、判斷、寫入在同一個同步步驟完成，中間不會插入其他請求，
 * 所以並行請求也不會超出上限。同步的儲存介面有兩種：Durable Object 的 `ctx.storage.kv`
 * （worker.mjs）與下方的記憶體版（node.mjs、測試）。
 *
 * @typedef {{ key: string, limit: number, ttl: number, code: string }} Limit `ttl` 以秒計。
 * @typedef {{ count: number, expiresAt: number }} Counter
 */
const MAX_MEMORY_ENTRIES = 10_000;

/**
 * 全部都未達上限時各計一次，否則一個都不計。
 * @param {{ get(key: string): Counter | undefined, put(key: string, value: Counter): void }} storage
 * @param {Limit[]} limits
 * @param {number} now
 * @returns {string | null} 已達上限的錯誤碼；計數成功則為 null。
 */
export function consumeLimits(storage, limits, now) {
  const used = limits.map(({ key }) => {
    const counter = storage.get(key);
    return counter && counter.expiresAt > now ? counter.count : 0;
  });
  const reached = limits.find(({ limit }, i) => used[i] >= limit);
  if (reached) return reached.code;
  limits.forEach(({ key, ttl }, i) => storage.put(key, { count: used[i] + 1, expiresAt: now + ttl * 1000 }));
  return null;
}

/** 送出付費請求最多等這麼久；Worker 中途被終止時，登記會在這之後失效。 */
const CLAIM_TTL_MS = 120_000;
/** 與 App 保留未完成試穿的時間相同（src/domain/tryon.ts 的 PENDING_TRYON_MAX_AGE_MS）。 */
const SUBMISSION_TTL_MS = 86_400_000;

/**
 * 付費請求的登記簿：同一個 requestId 只會付費一次，App 斷線後也能用它查回試穿編號。
 * 每個函式都是同步的，理由同 consumeLimits。
 *
 * @typedef {{ jobId: string | null, expiresAt: number }} Submission `jobId` 為 null 表示正在送往 FASHN。
 * @param {{ get(key: string): Submission | undefined }} storage
 * @returns {{ jobId: string | null } | null} 沒有登記過則為 null。
 */
export function findSubmission(storage, requestId, now) {
  const found = storage.get(`submission:${requestId}`);
  return found && found.expiresAt > now ? { jobId: found.jobId } : null;
}

/** 登記並回傳 null；已經登記過則回傳原本的登記，呼叫端不可再付費。 */
export function claimSubmission(storage, requestId, now) {
  const existing = findSubmission(storage, requestId, now);
  if (!existing) storage.put(`submission:${requestId}`, { jobId: null, expiresAt: now + CLAIM_TTL_MS });
  return existing;
}

/** 記下試穿編號；`jobId` 為 null 表示沒有成立，取消登記。 */
export function settleSubmission(storage, requestId, jobId, now) {
  const key = `submission:${requestId}`;
  if (jobId === null) storage.delete(key);
  else storage.put(key, { jobId, expiresAt: now + SUBMISSION_TTL_MS });
}

/**
 * 計數的 key 含 IP，過期後要刪除。
 * @param {{ list(): Iterable<[string, { expiresAt: number }]>, delete(key: string): unknown }} storage
 * @param {number} now
 * @returns {boolean} 是否還有未過期的項目。
 */
export function deleteExpired(storage, now) {
  const entries = [...storage.list()];
  const expired = entries.filter(([, { expiresAt }]) => expiresAt <= now);
  for (const [key] of expired) storage.delete(key);
  return expired.length < entries.length;
}

/** 只適合單一 process。滿了就淘汰最久沒寫入的項目，持續寫入的全站計數因此不會被沖掉。 */
function createMemoryStorage() {
  const entries = new Map();
  return {
    get: (key) => entries.get(key),
    put(key, value) {
      entries.delete(key);
      if (entries.size >= MAX_MEMORY_ENTRIES) entries.delete(entries.keys().next().value);
      entries.set(key, value);
    },
    delete: (key) => entries.delete(key),
  };
}

export function createMemoryLimiter(now = () => Date.now()) {
  const storage = createMemoryStorage();
  return {
    /** @param {Limit[]} limits */
    consume: async (limits) => consumeLimits(storage, limits, now()),
  };
}

export function createMemorySubmissions(now = () => Date.now()) {
  const storage = createMemoryStorage();
  return {
    find: async (requestId) => findSubmission(storage, requestId, now()),
    claim: async (requestId) => claimSubmission(storage, requestId, now()),
    settle: async (requestId, jobId) => settleSubmission(storage, requestId, jobId, now()),
  };
}
