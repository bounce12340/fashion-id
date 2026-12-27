import { MAX_UPLOAD_SIDE, fitWithin } from '../image';
import {
  MAX_TRYON_HISTORY,
  PENDING_TRYON_MAX_AGE_MS,
  addHistoryEntry,
  normalizeReport,
  parsePendingTryOn,
  parseTryOnHistory,
  shopUrlFor,
  tryOnErrorFromResponse,
} from '../tryon';
import type { TryOnHistoryEntry } from '../tryon';

describe('tryOnErrorFromResponse', () => {
  it.each([
    [429, 'rate_limited', 'rate_limited'],
    [429, 'ip_daily_limit_reached', 'daily_limit'],
    [429, 'daily_limit_reached', 'daily_limit'],
    [413, 'payload_too_large', 'image_too_large'],
    [400, 'invalid_image', 'invalid_image'],
    [422, 'no_product_image', 'no_product_image'],
    [429, 'upstream_busy', 'busy'],
    [503, 'limiter_unavailable', 'busy'],
    [503, 'out_of_credits', 'server'],
    [500, 'upstream_auth', 'server'],
    [429, 'something_new', 'server'],
    [400, 'toString', 'server'],
    [413, undefined, 'image_too_large'],
    [429, undefined, 'rate_limited'],
    [502, undefined, 'server'],
  ])('%s %s -> %s', (status, proxyError, code) => {
    expect(tryOnErrorFromResponse(status, proxyError).code).toBe(code);
  });

  it('marks 429 and 5xx as transient', () => {
    expect([429, 500, 503, 400, 404].map((status) => tryOnErrorFromResponse(status).transient)).toEqual([true, true, true, false, false]);
  });
});

describe('shopUrlFor', () => {
  it('only offers product pages', () => {
    expect(shopUrlFor(' https://shop.example.com/p/1 ')).toBe('https://shop.example.com/p/1');
    expect(shopUrlFor('https://cdn.example.com/a.jpg?w=1')).toBeNull();
    expect(shopUrlFor('http://shop.example.com/p/1')).toBeNull();
  });
});

describe('parsePendingTryOn', () => {
  const now = 1_800_000_000_000;
  const pending = { requestId: 'r', id: 'j', startedAt: now - 1000, shopUrl: 'https://shop.example.com/p' };

  it('returns a recent job', () => {
    expect(parsePendingTryOn(pending, now)).toEqual(pending);
    expect(parsePendingTryOn({ ...pending, shopUrl: 'javascript:alert(1)' }, now)?.shopUrl).toBeNull();
    expect(parsePendingTryOn({ ...pending, id: null }, now)?.id).toBeNull();
  });

  it('drops expired and malformed records', () => {
    expect(parsePendingTryOn({ ...pending, startedAt: now - PENDING_TRYON_MAX_AGE_MS - 1 }, now)).toBeNull();
    expect(parsePendingTryOn({ ...pending, startedAt: now + PENDING_TRYON_MAX_AGE_MS + 1 }, now)).toBeNull();
    for (const raw of [null, 'x', {}, { ...pending, id: '' }, { ...pending, id: undefined }, { ...pending, requestId: '' }, { ...pending, startedAt: 'now' }]) {
      expect(parsePendingTryOn(raw, now)).toBeNull();
    }
  });
});

describe('history list', () => {
  const entry = (n: number): TryOnHistoryEntry => ({ id: `j${n}`, fileName: `tryon-${n}.png`, createdAt: n, shopUrl: null });

  it('keeps the newest entries and reports the ones to delete', () => {
    let entries: TryOnHistoryEntry[] = [];
    for (let n = 1; n <= MAX_TRYON_HISTORY; n++) entries = addHistoryEntry(entries, entry(n)).entries;
    const result = addHistoryEntry(entries, entry(99));
    expect(result.entries).toHaveLength(MAX_TRYON_HISTORY);
    expect(result.entries[0].id).toBe('j99');
    expect(result.removed.map((e) => e.id)).toEqual(['j1']);
  });

  it('never drops the new entry, even when the clock was set back', () => {
    const existing = Array.from({ length: MAX_TRYON_HISTORY }, (_, i) => entry(100 + i));
    const result = addHistoryEntry(existing, entry(1));
    expect(result.entries).toHaveLength(MAX_TRYON_HISTORY);
    expect(result.entries.at(-1)?.id).toBe('j1');
    expect(result.removed.map((e) => e.id)).toEqual(['j100']);
  });

  it('replaces an entry with the same id, never reporting a file still in use', () => {
    const again = { ...entry(1), fileName: 'tryon-5.png', createdAt: 5 };
    expect(addHistoryEntry([entry(1)], again)).toEqual({ entries: [again], removed: [entry(1)] });
    expect(addHistoryEntry([entry(1)], entry(1))).toEqual({ entries: [entry(1)], removed: [] });
  });

  it('parses defensively, newest first', () => {
    const bad = [null, { ...entry(3), id: 7 }, { ...entry(3), fileName: '../secret.png' }, { ...entry(3), createdAt: null }];
    expect(parseTryOnHistory([entry(1), ...bad, entry(2)])).toEqual([entry(2), entry(1)]);
    expect(parseTryOnHistory({})).toEqual([]);
  });
});

describe('normalizeReport', () => {
  it('leaves out empty fields and limits the comment', () => {
    expect(normalizeReport({ id: '', reason: 'other', comment: '  ' })).toEqual({ reason: 'other' });
    expect(normalizeReport({ reason: 'other', comment: 'a'.repeat(600) }).comment).toHaveLength(500);
    expect(normalizeReport({ reason: 'other', comment: `${'a'.repeat(499)}😀` }).comment).toBe('a'.repeat(499));
  });
});

describe('fitWithin', () => {
  it('scales the long side down and never up', () => {
    expect(fitWithin(4000, 3000, MAX_UPLOAD_SIDE)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000, MAX_UPLOAD_SIDE)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(1600, 900, MAX_UPLOAD_SIDE)).toBeNull();
    expect(fitWithin(100_000, 10, MAX_UPLOAD_SIDE)).toEqual({ width: 1600, height: 1 });
  });
});
