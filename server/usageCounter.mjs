/**
 * 固定時間窗的用量計數。讀取、判斷、寫入在同一個同步步驟完成，中間不會插入其他請求，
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

/**
 * 計數的 key 含 IP，過期後要刪除。
 * @param {{ list(): Iterable<[string, Counter]>, delete(key: string): unknown }} storage
 * @param {number} now
 * @returns {boolean} 是否還有未過期的計數。
 */
export function deleteExpired(storage, now) {
  const entries = [...storage.list()];
  const expired = entries.filter(([, { expiresAt }]) => expiresAt <= now);
  for (const [key] of expired) storage.delete(key);
  return expired.length < entries.length;
}

/** 只適合單一 process。滿了就淘汰最久沒寫入的項目，持續寫入的全站計數因此不會被沖掉。 */
export function createMemoryLimiter(now = () => Date.now()) {
  const entries = new Map();
  const storage = {
    get: (key) => entries.get(key),
    put(key, value) {
      entries.delete(key);
      if (entries.size >= MAX_MEMORY_ENTRIES) entries.delete(entries.keys().next().value);
      entries.set(key, value);
    },
  };
  return {
    /** @param {Limit[]} limits */
    consume: async (limits) => consumeLimits(storage, limits, now()),
  };
}
