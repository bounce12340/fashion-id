import assert from 'node:assert/strict';
import { test } from 'node:test';
import { claimSubmission, consumeLimits, createMemoryLimiter, deleteExpired, findSubmission, settleSubmission } from './usageCounter.mjs';

const limit = (key, max, ttl = 60) => ({ key, limit: max, ttl, code: `${key}_reached` });

function mapStorage() {
  const data = new Map();
  return {
    data,
    get: (key) => data.get(key),
    put: (key, value) => void data.set(key, value),
    delete: (key) => data.delete(key),
    list: () => data.entries(),
  };
}

test('任一上限已滿就回它的錯誤碼，而且全部都不計次', () => {
  const storage = mapStorage();
  assert.equal(consumeLimits(storage, [limit('ip', 5), limit('day', 1)], 0), null);
  assert.equal(consumeLimits(storage, [limit('ip', 5), limit('day', 1)], 0), 'day_reached');
  assert.equal(storage.data.get('ip').count, 1);
  assert.equal(storage.data.get('day').count, 1);
});

test('過期的計數視為零', () => {
  const storage = mapStorage();
  assert.equal(consumeLimits(storage, [limit('ip', 1)], 0), null);
  assert.equal(consumeLimits(storage, [limit('ip', 1)], 59_999), 'ip_reached');
  assert.equal(consumeLimits(storage, [limit('ip', 1)], 60_000), null);
});

test('同時送出的請求剛好用到上限，不會超出', async () => {
  const limiter = createMemoryLimiter(() => 0);
  const results = await Promise.all(Array.from({ length: 500 }, () => limiter.consume([limit('day', 100)])));
  assert.equal(results.filter((code) => code === null).length, 100);
});

test('清除只刪過期的計數，並回報是否還有剩', () => {
  const storage = mapStorage();
  consumeLimits(storage, [limit('minute', 9, 60), limit('day', 9, 3600)], 0);
  assert.equal(deleteExpired(storage, 60_000), true);
  assert.deepEqual([...storage.data.keys()], ['day']);
  assert.equal(deleteExpired(storage, 3_600_000), false);
  assert.equal(storage.data.size, 0);
});

test('登記中的付費請求兩分鐘後失效，成立的保留一天', () => {
  const storage = mapStorage();
  assert.equal(claimSubmission(storage, 'r', 0), null);
  assert.deepEqual(claimSubmission(storage, 'r', 119_999), { jobId: null });
  assert.equal(findSubmission(storage, 'r', 120_000), null);

  settleSubmission(storage, 'r', 'job-1', 0);
  assert.deepEqual(findSubmission(storage, 'r', 86_399_999), { jobId: 'job-1' });
  assert.equal(deleteExpired(storage, 86_400_000), false);
  assert.equal(storage.data.size, 0);
});
