/**
 * App 的 client 與正式的 proxy handler 之間的合約：兩邊各自的測試都用假的對方，
 * 只有這裡會發現欄位名稱、錯誤碼或圖片格式對不起來。
 */
import { randomUUID } from 'node:crypto';
import type { TryOnErrorCode } from '@/domain/tryon';
import { createTryOnClient } from '@/services/tryon/tryOnClient';
import type { TryOnRequest } from '@/services/tryon/tryOnClient';
import { createHandler } from '../server/handler.mjs';
import { createFakeFashn, resultUrl } from './fakeFashn';

const PROXY = 'https://proxy.example';
const PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
const REQUEST = { modelImage: PHOTO, garmentImage: PHOTO, category: 'tops' } satisfies Omit<TryOnRequest, 'requestId'>;
const request = (changes: Partial<TryOnRequest> = {}): TryOnRequest => ({ requestId: randomUUID(), ...REQUEST, ...changes });

function setUp({ env = {}, brokenLimiter = false }: { env?: Record<string, string>; brokenLimiter?: boolean } = {}) {
  const fashn = createFakeFashn();
  const saved: string[] = [];
  const reports = { put: async (_key: string, value: string) => void saved.push(value) };
  const limiter = brokenLimiter
    ? {
        consume: async () => {
          throw new Error('Durable Object unavailable');
        },
      }
    : undefined;
  let clock = Date.UTC(2026, 0, 1);
  const handle = createHandler({ fetchImpl: fashn.fetch, now: () => clock });
  const client = createTryOnClient({
    baseUrl: PROXY,
    fetchFn: (url, init) =>
      handle(new Request(url, init), { FASHN_API_KEY: 'fashn-test-key', ...env }, { clientIp: '203.0.113.7', limiter, reports }),
    now: () => clock,
    sleep: async (ms) => {
      clock += ms;
    },
  });
  return { client, fashn, saved };
}

// Handler 每次失敗都會寫一行紀錄；這裡只關心回應。
beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

describe('試穿', () => {
  it('從送出到拿到結果圖，金鑰只出現在 proxy 到 FASHN 這一段', async () => {
    const { client, fashn } = setUp();
    fashn.outcome = 'processing';
    const id = await client.submit(request());
    fashn.finish(id);

    await expect(client.waitForResult(id)).resolves.toBe(resultUrl(id));
    expect(fashn.runs).toEqual([
      {
        authorization: 'Bearer fashn-test-key',
        inputs: { model_image: PHOTO, garment_image: PHOTO, category: 'tops', mode: 'balanced' },
      },
    ]);
  });

  it('貼上商品頁網址時，送給 FASHN 的是頁面上的商品圖', async () => {
    const { client, fashn } = setUp();
    fashn.pages.set('https://shop.example/p/1', '<meta property="og:image" content="/img/shirt.jpg">');
    await client.run(request({ garmentImage: 'https://shop.example/p/1' }));
    expect(fashn.runs[0].inputs.garment_image).toBe('https://shop.example/img/shirt.jpg');
  });

  it('等不到結果時逾時，而且不會重新送出', async () => {
    const { client, fashn } = setUp();
    fashn.outcome = 'processing';
    // 也代表 3 分鐘內的查詢都沒有撞到 proxy 的查詢上限，否則錯誤會是 rate_limited。
    await expect(client.run(request())).rejects.toMatchObject({ code: 'timeout' });
    expect(fashn.runs).toHaveLength(1);
  });
});

describe('同一個 requestId', () => {
  it('重複送出只付費一次，得到同一個試穿', async () => {
    const { client, fashn } = setUp();
    const same = request();
    const id = await client.submit(same);
    await expect(client.submit(same)).resolves.toBe(id);
    await expect(client.findSubmission(same.requestId)).resolves.toBe(id);
    expect(fashn.runs).toHaveLength(1);
  });

  it('沒有成立的試穿查得到「不存在」，之後可以用同一個編號重送', async () => {
    const { client, fashn } = setUp();
    const same = request();
    fashn.runError = { status: 500, name: 'InternalServerError' };
    await expect(client.submit(same)).rejects.toMatchObject({ code: 'server' });
    await expect(client.findSubmission(same.requestId)).resolves.toBeNull();
    fashn.runError = null;
    await expect(client.submit(same)).resolves.toBe('job-2');
  });
});

describe('proxy 的錯誤碼會變成 App 認得的錯誤', () => {
  type Case = {
    env?: Record<string, string>;
    brokenLimiter?: boolean;
    changes?: Partial<TryOnRequest>;
    runError?: { status: number; name: string };
    /** 先成功送出幾次，用來把額度用完。 */
    before?: number;
    code: TryOnErrorCode;
    /** 這次失敗有沒有花到錢。 */
    paid?: boolean;
  };
  const cases: [string, Case][] = [
    ['每分鐘上限', { env: { RATE_LIMIT_PER_MINUTE: '1' }, before: 1, code: 'rate_limited' }],
    ['個人每日上限', { env: { PER_IP_DAILY_LIMIT: '1' }, before: 1, code: 'daily_limit' }],
    ['全站每日上限', { env: { DAILY_LIMIT: '1' }, before: 1, code: 'daily_limit' }],
    ['圖片過大', { changes: { modelImage: PHOTO + 'A'.repeat(15 * 1024 * 1024) }, code: 'image_too_large' }],
    ['不是圖片', { changes: { modelImage: 'data:image/jpeg;base64,aGVsbG8gd29ybGQh' }, code: 'invalid_image' }],
    ['商品頁沒有圖片', { changes: { garmentImage: 'https://shop.example/none' }, code: 'no_product_image' }],
    ['計數儲存故障', { brokenLimiter: true, code: 'busy' }],
    ['FASHN 忙碌', { runError: { status: 429, name: 'RateLimitExceeded' }, code: 'busy', paid: true }],
    ['FASHN 額度用完', { runError: { status: 429, name: 'OutOfCredits' }, code: 'server', paid: true }],
    ['FASHN 拒絕金鑰', { runError: { status: 401, name: 'UnauthorizedAccess' }, code: 'server', paid: true }],
    ['proxy 沒有設定金鑰', { env: { FASHN_API_KEY: '' }, code: 'server' }],
  ];

  it.each(cases)('%s', async (_name, { env, brokenLimiter, changes, runError, before = 0, code, paid = false }) => {
    const { client, fashn } = setUp({ env, brokenLimiter });
    for (let i = 0; i < before; i++) await client.submit(request());
    fashn.runError = runError ?? null;
    await expect(client.submit(request(changes))).rejects.toMatchObject({ code });
    expect(fashn.runs).toHaveLength(before + (paid ? 1 : 0));
  });

  it('FASHN 生成失敗', async () => {
    const { client, fashn } = setUp();
    fashn.outcome = 'failed';
    await expect(client.run(request())).rejects.toMatchObject({ code: 'failed' });
  });
});

describe('回報', () => {
  it('proxy 接受 App 送出的每一種回報，而且只存回報內容', async () => {
    const { client, saved } = setUp();
    await client.report({ id: 'job-1', reason: 'wrong_body', comment: `  ${'衣'.repeat(600)}` });
    await client.report({ reason: 'inappropriate' });
    await client.report({ id: 'job-1', reason: 'offensive', comment: '' });
    await client.report({ id: 'job-1', reason: 'other', comment: '顏色不對' });

    const reports = saved.map((value) => JSON.parse(value));
    expect(reports).toHaveLength(4);
    expect(reports).toContainEqual({ id: 'job-1', reason: 'other', comment: '顏色不對' });
    expect(reports).toContainEqual({ reason: 'inappropriate' });
    expect(reports[0].comment).toHaveLength(500);
  });
});
