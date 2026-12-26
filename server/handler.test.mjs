import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { createHandler } from './handler.mjs';
import { createMemoryLimiter } from './usageCounter.mjs';

const ENV = { FASHN_API_KEY: 'test-key' };
// 只有 JPEG 檔頭，足以通過 proxy 的格式檢查。
const IMAGE = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';

/** 每個測試各自收集 console.error，順便讓測試輸出保持乾淨。 */
let logged = [];
beforeEach(() => {
  logged = [];
  mock.restoreAll();
  mock.method(console, 'error', (...args) => logged.push(args));
});
const logs = () => logged.map((args) => {
  assert.equal(args.length, 1);
  assert.ok(!args[0].includes('\n'));
  return JSON.parse(args[0]);
});

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function fakeFetch(...responses) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  return { fetchImpl, calls };
}

function post(body) {
  return new Request('http://proxy.test/v1/tryon', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

test('health check reports whether the key is configured, never the key itself', async () => {
  const handle = createHandler(fakeFetch());
  const res = await handle(new Request('http://proxy.test/health'), {});
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, configured: false });
  const configured = await handle(new Request('http://proxy.test/health'), ENV);
  assert.deepEqual(await configured.json(), { ok: true, configured: true });
});

test('refuses to run when FASHN_API_KEY is missing', async () => {
  const { fetchImpl, calls } = fakeFetch();
  const res = await createHandler({ fetchImpl })(post({ modelImage: IMAGE, garmentImage: IMAGE }), {});
  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), { error: 'server_not_configured' });
  assert.equal(calls.length, 0);
});

test('submit forwards to FASHN with the server-side key and mapped category', async () => {
  const { fetchImpl, calls } = fakeFetch(jsonResponse({ id: 'job-123', error: null }));
  const res = await createHandler({ fetchImpl })(
    post({ modelImage: IMAGE, garmentImage: 'https://cdn.example.com/dress.jpg', category: 'dresses' }),
    ENV,
  );
  assert.equal(res.status, 202);
  assert.deepEqual(await res.json(), { id: 'job-123' });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.fashn.ai/v1/run');
  assert.equal(calls[0].init.headers.authorization, 'Bearer test-key');
  const sent = JSON.parse(calls[0].init.body);
  assert.equal(sent.model_name, 'tryon-v1.6');
  assert.equal(sent.inputs.category, 'one-pieces');
  assert.equal(sent.inputs.model_image, IMAGE);
  assert.equal(sent.inputs.garment_image, 'https://cdn.example.com/dress.jpg');
});

test('unknown or hostile categories fall back to auto', async () => {
  const { fetchImpl, calls } = fakeFetch(jsonResponse({ id: 'job-1' }));
  await createHandler({ fetchImpl })(post({ modelImage: IMAGE, garmentImage: IMAGE, category: '__proto__' }), ENV);
  assert.equal(JSON.parse(calls[0].init.body).inputs.category, 'auto');
});

test('rejects invalid bodies before calling FASHN', async () => {
  const { fetchImpl, calls } = fakeFetch();
  const handle = createHandler({ fetchImpl });
  const cases = [
    ['not json', 'invalid_json'],
    [{ modelImage: IMAGE }, 'invalid_image'],
    [{ modelImage: 'http://insecure.example.com/a.jpg', garmentImage: IMAGE }, 'invalid_image'],
    [{ modelImage: 'file:///etc/passwd', garmentImage: IMAGE }, 'invalid_image'],
  ];
  for (const [body, error] of cases) {
    const res = await handle(post(body), { ...ENV, RATE_LIMIT_PER_MINUTE: '100' });
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error });
  }
  assert.equal(calls.length, 0);
});

test('upstream failures become 502 without leaking the key', async () => {
  const { fetchImpl } = fakeFetch(jsonResponse({ error: { name: 'BadRequest', message: 'bad image' } }, 400));
  const res = await createHandler({ fetchImpl })(post({ modelImage: IMAGE, garmentImage: IMAGE }), ENV);
  assert.equal(res.status, 502);
  const text = await res.text();
  assert.ok(!text.includes('test-key'));
  assert.deepEqual(JSON.parse(text), { error: 'upstream_error', upstreamStatus: 400, message: 'bad image' });
});

test('network errors to FASHN become 502', async () => {
  const { fetchImpl } = fakeFetch(new Error('ECONNRESET'));
  const res = await createHandler({ fetchImpl })(post({ modelImage: IMAGE, garmentImage: IMAGE }), ENV);
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), { error: 'upstream_unreachable' });
});

test('rate limits submissions per client within one minute', async () => {
  let time = 1_000_000;
  const { fetchImpl } = fakeFetch(jsonResponse({ id: 'a' }), jsonResponse({ id: 'b' }), jsonResponse({ id: 'c' }));
  const handle = createHandler({ fetchImpl, now: () => time });
  const env = { ...ENV, RATE_LIMIT_PER_MINUTE: '2' };
  const send = (clientIp) => handle(post({ modelImage: IMAGE, garmentImage: IMAGE }), env, { clientIp });

  assert.equal((await send('1.1.1.1')).status, 202);
  assert.equal((await send('1.1.1.1')).status, 202);
  assert.equal((await send('1.1.1.1')).status, 429);
  assert.equal((await send('2.2.2.2')).status, 202, 'other clients are unaffected');
  time += 61_000;
  assert.notEqual((await send('1.1.1.1')).status, 429, 'a new minute starts a new window');
});

/** 記下寫入內容的假 KV。 */
function fakeReports() {
  const puts = [];
  return { puts, put: async (key, value, options) => void puts.push({ key, value, options }) };
}

test('daily limit caps all clients together and resets the next UTC day', async () => {
  let time = 20_000 * 86_400_000;
  const { fetchImpl, calls } = fakeFetch(jsonResponse({ id: 'a' }), jsonResponse({ id: 'b' }), jsonResponse({ id: 'c' }));
  const handle = createHandler({ fetchImpl, now: () => time });
  const env = { ...ENV, DAILY_LIMIT: '2', RATE_LIMIT_PER_MINUTE: '50' };
  const send = (clientIp) => handle(post({ modelImage: IMAGE, garmentImage: IMAGE }), env, { clientIp });

  assert.equal((await send('1.1.1.1')).status, 202);
  assert.equal((await send('2.2.2.2')).status, 202);
  const blocked = await send('3.3.3.3');
  assert.equal(blocked.status, 429);
  assert.deepEqual(await blocked.json(), { error: 'daily_limit_reached' });
  assert.equal(calls.length, 2, 'FASHN is not called once the cap is reached');
  time += 86_400_000;
  assert.equal((await send('3.3.3.3')).status, 202);
});

test('invalid requests do not use up the daily limit', async () => {
  const { fetchImpl } = fakeFetch(jsonResponse({ id: 'a' }));
  const handle = createHandler({ fetchImpl });
  const env = { ...ENV, DAILY_LIMIT: '1', RATE_LIMIT_PER_MINUTE: '50' };
  assert.equal((await handle(post({ modelImage: 'nope', garmentImage: IMAGE }), env)).status, 400);
  assert.equal((await handle(post({ modelImage: IMAGE, garmentImage: IMAGE }), env)).status, 202);
});

test('separate isolates share one limit through the shared limiter', async () => {
  const limiter = createMemoryLimiter();
  const env = { ...ENV, DAILY_LIMIT: '1', RATE_LIMIT_PER_MINUTE: '50' };
  const isolateA = createHandler({ fetchImpl: fakeFetch(jsonResponse({ id: 'a' })).fetchImpl });
  const isolateB = createHandler({ fetchImpl: fakeFetch(jsonResponse({ id: 'b' })).fetchImpl });

  assert.equal((await isolateA(post({ modelImage: IMAGE, garmentImage: IMAGE }), env, { clientIp: '1.1.1.1', limiter })).status, 202);
  assert.equal((await isolateB(post({ modelImage: IMAGE, garmentImage: IMAGE }), env, { clientIp: '2.2.2.2', limiter })).status, 429);
});

test('並行送出也不會超過每日上限', async () => {
  let paid = 0;
  const handle = createHandler({ fetchImpl: async () => { paid += 1; return jsonResponse({ id: 'a' }); } });
  const env = { ...ENV, DAILY_LIMIT: '5' };
  const sends = Array.from({ length: 60 }, (_, i) => handle(post({ modelImage: IMAGE, garmentImage: IMAGE }), env, { clientIp: `1.1.1.${i}` }));
  const statuses = (await Promise.all(sends)).map((res) => res.status);
  assert.equal(statuses.filter((status) => status === 202).length, 5);
  assert.equal(paid, 5);
});

test('a failing limiter refuses submissions instead of letting them through uncounted', async () => {
  const { fetchImpl, calls } = fakeFetch(jsonResponse({ id: 'a' }));
  const limiter = { consume: async () => { throw new Error('durable object down'); } };
  const res = await createHandler({ fetchImpl })(post({ modelImage: IMAGE, garmentImage: IMAGE }), ENV, { limiter });
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: 'limiter_unavailable' });
  assert.equal(calls.length, 0);
});

test('status normalises FASHN states', async () => {
  const { fetchImpl, calls } = fakeFetch(
    jsonResponse({ status: 'processing' }),
    jsonResponse({ status: 'completed', output: ['https://cdn.fashn.ai/out.png'] }),
    jsonResponse({ status: 'completed', output: [] }),
    jsonResponse({ status: 'failed', error: { name: 'PoseError', message: 'no pose found' } }),
  );
  const handle = createHandler({ fetchImpl });
  const get = () => handle(new Request('http://proxy.test/v1/tryon/job-123'), ENV).then((res) => res.json());

  assert.deepEqual(await get(), { status: 'pending' });
  assert.deepEqual(await get(), { status: 'completed', output: ['https://cdn.fashn.ai/out.png'] });
  assert.deepEqual(await get(), { status: 'failed', error: 'empty_output' });
  assert.deepEqual(await get(), { status: 'failed', error: 'no pose found' });
  assert.equal(calls[0].url, 'https://api.fashn.ai/v1/status/job-123');
  assert.equal(calls[0].init.headers.authorization, 'Bearer test-key');
});

test('status rejects malformed ids and unknown routes', async () => {
  const { fetchImpl, calls } = fakeFetch();
  const handle = createHandler({ fetchImpl });
  const bad = await handle(new Request('http://proxy.test/v1/tryon/a%20b..'), ENV);
  assert.equal(bad.status, 400);
  const missing = await handle(new Request('http://proxy.test/v1/other'), ENV);
  assert.equal(missing.status, 404);
  assert.equal(calls.length, 0);
});

test('status maps upstream errors', async () => {
  const { fetchImpl } = fakeFetch(jsonResponse({ error: 'not found' }, 404), jsonResponse({}, 500));
  const handle = createHandler({ fetchImpl });
  assert.equal((await handle(new Request('http://proxy.test/v1/tryon/x'), ENV)).status, 404);
  assert.equal((await handle(new Request('http://proxy.test/v1/tryon/x'), ENV)).status, 502);
});

const VALID = { modelImage: IMAGE, garmentImage: IMAGE };
const LOOSE = { ...ENV, RATE_LIMIT_PER_MINUTE: '1000', PER_IP_DAILY_LIMIT: '1000', DAILY_LIMIT: '1000' };
const okFetch = async () => jsonResponse({ id: 'job' });
const base64 = (...bytes) => Buffer.from(bytes).toString('base64');

test('data URL 必須真的是 JPEG、PNG 或 WebP', async () => {
  const handle = createHandler({ fetchImpl: okFetch });
  const send = (image) => handle(post({ modelImage: image, garmentImage: IMAGE }), LOOSE);
  const png = base64(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13);
  const webp = Buffer.from('RIFF\x01\x02\x03\x04WEBPVP8 ', 'latin1').toString('base64');
  for (const payload of [png, webp]) assert.equal((await send(`data:image/png;base64,${payload}`)).status, 202);

  const heic = Buffer.from('\0\0\0\x18ftypheic\0\0\0\0', 'latin1').toString('base64');
  const wav = Buffer.from('RIFF\x01\x02\x03\x04WAVEfmt ', 'latin1').toString('base64');
  for (const payload of [heic, wav, Buffer.from('<html></html>').toString('base64'), 'AAAA', '/', '!!!!', '']) {
    const res = await send(`data:image/jpeg;base64,${payload}`);
    assert.equal(res.status, 400, payload);
    assert.deepEqual(await res.json(), { error: 'invalid_image' });
  }
});

test('https scheme 不分大小寫，不安全的網址在任何連線之前就擋下', async () => {
  const { fetchImpl, calls } = fakeFetch(jsonResponse({ id: 'job' }));
  const handle = createHandler({ fetchImpl });
  for (const url of ['https://127.0.0.1/a.jpg', 'https://localhost/', 'https://db.internal/a', 'https://u:p@example.com/a.jpg', 'https://example.com:444/a']) {
    for (const body of [{ ...VALID, garmentImage: url }, { ...VALID, modelImage: url }]) {
      const res = await handle(post(body), LOOSE);
      assert.equal(res.status, 400, url);
      assert.deepEqual(await res.json(), { error: 'invalid_image' });
    }
  }
  assert.equal(calls.length, 0);
  assert.equal((await handle(post({ ...VALID, garmentImage: 'HTTPS://cdn.example.com/a.PNG' }), LOOSE)).status, 202);
  assert.equal(calls.length, 1, '圖片網址不必先抓');
  assert.equal(JSON.parse(calls[0].init.body).inputs.garment_image, 'https://cdn.example.com/a.PNG');
});

test('商品頁網址會換成商品圖再送給 FASHN', async () => {
  const page = new Response('<meta property="og:image" content="/dress.jpg">', { headers: { 'content-type': 'text/html' } });
  const { fetchImpl, calls } = fakeFetch(page, jsonResponse({ id: 'job' }));
  const res = await createHandler({ fetchImpl })(post({ ...VALID, garmentImage: 'https://shop.example.com/p/1' }), ENV);
  assert.equal(res.status, 202);
  assert.equal(calls[0].url, 'https://shop.example.com/p/1');
  assert.equal(calls[0].init.headers.authorization, undefined, '金鑰不得送到商店網站');
  assert.equal(JSON.parse(calls[1].init.body).inputs.garment_image, 'https://shop.example.com/dress.jpg');
});

test('找不到商品圖回 422，而且不計入每日額度', async () => {
  const { fetchImpl, calls } = fakeFetch(new Response('<title>hi</title>', { headers: { 'content-type': 'text/html' } }), new Error('down'), jsonResponse({ id: 'a' }));
  const handle = createHandler({ fetchImpl });
  const env = { ...LOOSE, DAILY_LIMIT: '1', PER_IP_DAILY_LIMIT: '1' };
  for (let i = 0; i < 2; i += 1) {
    const res = await handle(post({ ...VALID, garmentImage: 'https://shop.example.com/p/secret-path' }), env, { clientIp: '1.1.1.1' });
    assert.equal(res.status, 422);
    assert.deepEqual(await res.json(), { error: 'no_product_image' });
  }
  assert.equal(calls.length, 2, '沒有呼叫 FASHN');
  assert.equal((await handle(post(VALID), env, { clientIp: '1.1.1.1' })).status, 202, '額度還在');
});

test('每個 IP 每日上限，隔天重置，不影響其他 IP', async () => {
  let time = 20_000 * 86_400_000;
  const handle = createHandler({ fetchImpl: okFetch, now: () => time });
  const env = { ...LOOSE, PER_IP_DAILY_LIMIT: '2' };
  const send = (clientIp) => handle(post(VALID), env, { clientIp });
  assert.equal((await send('1.1.1.1')).status, 202);
  assert.equal((await send('1.1.1.1')).status, 202);
  const blocked = await send('1.1.1.1');
  assert.equal(blocked.status, 429);
  assert.deepEqual(await blocked.json(), { error: 'ip_daily_limit_reached' });
  assert.equal((await send('2.2.2.2')).status, 202);
  time += 86_400_000;
  assert.equal((await send('1.1.1.1')).status, 202);
});

test('每個 IP 每日上限預設 20 次；被個人上限擋下時不消耗全站額度', async () => {
  const handle = createHandler({ fetchImpl: okFetch, now: () => 0 });
  const env = { ...ENV, RATE_LIMIT_PER_MINUTE: '1000', DAILY_LIMIT: '21' };
  const statuses = [];
  for (let i = 0; i < 25; i += 1) statuses.push((await handle(post(VALID), env, { clientIp: '1.1.1.1' })).status);
  assert.deepEqual(statuses, [...Array(20).fill(202), ...Array(5).fill(429)]);
  assert.equal((await handle(post(VALID), env, { clientIp: '2.2.2.2' })).status, 202, '全站第 21 次還能用');
});

test('全站額度用完時不消耗個人額度', async () => {
  const handle = createHandler({ fetchImpl: okFetch, now: () => 0 });
  const env = { ...LOOSE, DAILY_LIMIT: '1', PER_IP_DAILY_LIMIT: '1' };
  await handle(post(VALID), env, { clientIp: '1.1.1.1' });
  const send = async (dailyLimit) => handle(post(VALID), { ...env, DAILY_LIMIT: dailyLimit }, { clientIp: '2.2.2.2' });
  assert.deepEqual(await (await send('1')).json(), { error: 'daily_limit_reached' });
  assert.equal((await send('2')).status, 202, '個人額度還在');
});

test('IPv6 以 /64 計數，IPv4-mapped 位址視為 IPv4', async () => {
  const env = { ...LOOSE, RATE_LIMIT_PER_MINUTE: '1' };
  const share = async (first, second) => {
    const handle = createHandler({ fetchImpl: okFetch, now: () => 0 });
    await handle(post(VALID), env, { clientIp: first });
    return (await handle(post(VALID), env, { clientIp: second })).status === 429;
  };
  assert.equal(await share('2001:db8:1:2:aaaa::1', '2001:db8:1:2:bbbb:cccc:dddd:eeee'), true);
  assert.equal(await share('2001:db8:1:2::1', '2001:0DB8:0001:0002::1'), true);
  assert.equal(await share('2001:db8::1', '2001:db8:0:0:1::'), true);
  assert.equal(await share('fe80::1%eth0', 'fe80::2'), true);
  assert.equal(await share('2001:db8:1:2::1', '2001:db8:1:3::1'), false);
  assert.equal(await share('::ffff:1.2.3.4', '1.2.3.4'), true);
  assert.equal(await share('::ffff:1.2.3.4', '::ffff:1.2.3.5'), false);
});

test('FASHN 錯誤對應到可區分的錯誤碼，並保留 upstreamStatus', async () => {
  const cases = [
    [401, 'UnauthorizedAccess', 500, 'upstream_auth'],
    [403, 'Forbidden', 500, 'upstream_auth'],
    [429, 'OutOfCredits', 503, 'out_of_credits'],
    [429, 'RateLimitExceeded', 429, 'upstream_busy'],
    [429, 'ConcurrencyLimitExceeded', 429, 'upstream_busy'],
    [500, 'InternalServerError', 502, 'upstream_error'],
  ];
  for (const [upstreamStatus, name, status, error] of cases) {
    logged = [];
    const handle = createHandler(fakeFetch(jsonResponse({ error: name, message: 'details' }, upstreamStatus)));
    const res = await handle(post(VALID), ENV);
    assert.equal(res.status, status, name);
    const body = await res.json();
    assert.equal(body.error, error);
    assert.equal(body.upstreamStatus, upstreamStatus);
    assert.deepEqual(logs(), [{ code: error, upstreamStatus, upstreamError: name }]);
  }
});

test('過大的內容回 413', async () => {
  const handle = createHandler(fakeFetch());
  const res = await handle(post({ ...VALID, modelImage: IMAGE + 'A'.repeat(15 * 1024 * 1024) }), ENV);
  assert.equal(res.status, 413);
  assert.deepEqual(await res.json(), { error: 'payload_too_large' });
});

test('查詢狀態每個 IP 每分鐘限 300 次（同一個 NAT 後約 15 人同時輪詢），不呼叫共用的計數', async () => {
  let time = 0;
  const limiter = { consume: async () => assert.fail('不應使用共用計數') };
  const handle = createHandler({ fetchImpl: async () => jsonResponse({ status: 'processing' }), now: () => time });
  const get = (clientIp) => handle(new Request('http://proxy.test/v1/tryon/job'), ENV, { clientIp, limiter });
  for (let i = 0; i < 300; i += 1) assert.equal((await get('1.1.1.1')).status, 200);
  const blocked = await get('1.1.1.1');
  assert.equal(blocked.status, 429);
  assert.deepEqual(await blocked.json(), { error: 'rate_limited' });
  assert.equal((await get('2.2.2.2')).status, 200);
  time += 60_000;
  assert.equal((await get('1.1.1.1')).status, 200);
});

test('查詢狀態保留部署檢查所需的 upstreamStatus', async () => {
  for (const [upstreamStatus, status] of [[404, 404], [401, 502]]) {
    const handle = createHandler(fakeFetch(jsonResponse({ error: 'x' }, upstreamStatus)));
    const res = await handle(new Request('http://proxy.test/v1/tryon/deploy-check'), ENV);
    assert.equal(res.status, status);
    assert.deepEqual(await res.json(), { error: 'upstream_error', upstreamStatus });
  }
});

function report(body) {
  return new Request('http://proxy.test/v1/reports', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });
}

test('回報存成有期限的紀錄，不含 IP 與多餘欄位', async () => {
  const reports = fakeReports();
  const handle = createHandler({ ...fakeFetch(), now: () => Date.UTC(2026, 0, 2, 3, 4, 5) });
  const body = { id: 'job-1', reason: 'wrong_body', comment: '  手臂多一隻  ', modelImage: IMAGE };
  // 沒有設定 FASHN 金鑰也能回報。
  const res = await handle(report(body), {}, { clientIp: '1.2.3.4', reports });
  assert.equal(res.status, 202);
  assert.deepEqual(await res.json(), { ok: true });

  const saved = reports.puts;
  assert.equal(saved.length, 1);
  assert.match(saved[0].key, /^report:2026-01-02T03:04:05\.000Z:[0-9a-f-]{36}$/);
  assert.equal(saved[0].options.expirationTtl, 90 * 86_400);
  assert.deepEqual(JSON.parse(saved[0].value), { id: 'job-1', reason: 'wrong_body', comment: '手臂多一隻' });
});

test('回報驗證 reason、id 與意見長度', async () => {
  const reports = fakeReports();
  const handle = createHandler(fakeFetch());
  let ip = 0;
  const send = (body) => handle(report(body), LOOSE, { clientIp: `1.1.1.${(ip += 1)}`, reports });
  for (const reason of ['inappropriate', 'wrong_body', 'offensive', 'other']) assert.equal((await send({ reason })).status, 202);
  assert.equal((await send({ reason: 'other', comment: '字'.repeat(500) })).status, 202);
  const count = reports.puts.length;
  for (const body of [
    'not json', 'null', '[]', {}, { reason: 'spam' }, { reason: 'toString' }, { reason: ['other'] },
    { reason: 'other', comment: '字'.repeat(501) }, { reason: 'other', comment: 5 },
    { reason: 'other', id: 'a b' }, { reason: 'other', id: 5 }, 'x'.repeat(20_000),
  ]) {
    const res = await send(body);
    assert.equal(res.status, 400, JSON.stringify(body).slice(0, 60));
    assert.deepEqual(await res.json(), { error: 'invalid_report' });
  }
  assert.equal(reports.puts.length, count);
});

test('回報有自己的每分鐘限流，不佔用試穿次數；儲存失敗回 503', async () => {
  const reports = fakeReports();
  const handle = createHandler({ fetchImpl: okFetch, now: () => 0 });
  const env = { ...ENV, RATE_LIMIT_PER_MINUTE: '1' };
  const context = { clientIp: '1.1.1.1', reports };
  assert.equal((await handle(report({ reason: 'other' }), env, context)).status, 202);
  const blocked = await handle(report({ reason: 'other' }), env, context);
  assert.equal(blocked.status, 429);
  assert.deepEqual(await blocked.json(), { error: 'rate_limited' });
  assert.equal((await handle(post(VALID), env, context)).status, 202);

  const broken = { put: async () => { throw new Error('down'); } };
  const res = await handle(report({ reason: 'other' }), env, { reports: broken });
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: 'limiter_unavailable' });
});

test('回報有每個 IP 與全站的每日上限，超過後不再寫入儲存，也不影響試穿', async () => {
  let time = 0;
  const reports = fakeReports();
  const handle = createHandler({ fetchImpl: okFetch, now: () => time });
  const send = (clientIp) => {
    time += 60_000;
    return handle(report({ reason: 'other' }), ENV, { clientIp, reports });
  };
  for (let i = 0; i < 10; i += 1) assert.equal((await send('1.1.1.1')).status, 202);
  const writes = reports.puts.length;
  const blocked = await send('1.1.1.1');
  assert.equal(blocked.status, 429);
  assert.deepEqual(await blocked.json(), { error: 'ip_daily_limit_reached' });
  assert.equal(reports.puts.length, writes);

  for (let i = 0; i < 90; i += 1) assert.equal((await send(`2.2.2.${i}`)).status, 202);
  const full = await send('3.3.3.3');
  assert.equal(full.status, 429);
  assert.deepEqual(await full.json(), { error: 'daily_limit_reached' });
  assert.equal((await handle(post(VALID), ENV, { clientIp: '1.1.1.1', reports })).status, 202);

  time += 86_400_000;
  assert.equal((await send('1.1.1.1')).status, 202);
});

test('被每分鐘上限擋下或內容不正確的回報不寫入儲存', async () => {
  const reports = fakeReports();
  const handle = createHandler({ ...fakeFetch(), now: () => 0 });
  const env = { RATE_LIMIT_PER_MINUTE: '1' };
  assert.equal((await handle(report({ reason: 'spam' }), env, { clientIp: '1.1.1.1', reports })).status, 400);
  assert.equal((await handle(report({ reason: 'other' }), env, { clientIp: '1.1.1.1', reports })).status, 429);
  assert.equal(reports.puts.length, 0);
});

test('紀錄不含圖片、金鑰、IP、網址或上游訊息', async () => {
  const secretUrl = 'https://shop.example.com/p/private?token=abc';
  const context = { clientIp: '203.0.113.9' };
  const run = (responses, body) => createHandler(fakeFetch(...responses))(post(body), ENV, context);
  await run([jsonResponse({ error: 'BadRequest', message: `cannot load ${secretUrl} with test-key` }, 400)], VALID);
  await run([jsonResponse({ error: `cannot load ${secretUrl}` }, 400)], VALID);
  await run([new Error(`connect ${secretUrl}`)], VALID);
  await run([new Error('dns')], { ...VALID, garmentImage: secretUrl });
  await run([], { ...VALID, modelImage: 'nope' });
  await createHandler({ fetchImpl: async () => ({ get ok() { throw new TypeError(secretUrl); }, json: async () => null }) })(post(VALID), ENV, context);
  assert.deepEqual(logs(), [
    { code: 'upstream_error', upstreamStatus: 400, upstreamError: 'BadRequest' },
    { code: 'upstream_error', upstreamStatus: 400 },
    { code: 'upstream_unreachable' },
    { code: 'no_product_image' },
    { code: 'invalid_image' },
    { code: 'internal_error' },
  ]);
});

test('生成失敗也留下 FASHN 的錯誤名稱', async () => {
  const handle = createHandler(fakeFetch(jsonResponse({ status: 'failed', error: { name: 'ImageLoadError', message: 'https://secret' } })));
  await handle(new Request('http://proxy.test/v1/tryon/job'), ENV);
  assert.deepEqual(logs(), [{ code: 'generation_failed', upstreamError: 'ImageLoadError' }]);
});

test('成功的請求與未知路由不寫紀錄', async () => {
  const handle = createHandler({ fetchImpl: okFetch });
  await handle(post(VALID), ENV);
  await handle(new Request('http://proxy.test/favicon.ico'), ENV);
  assert.equal(logged.length, 0);
});

test('記憶體計數器滿了只淘汰最久沒寫入的項目，全站每日計數不會被沖掉', async () => {
  const handle = createHandler({ fetchImpl: okFetch, now: () => 0 });
  const env = { ...LOOSE, DAILY_LIMIT: '6000' };
  let accepted = 0;
  for (let i = 0; i < 6100; i += 1) {
    const res = await handle(post(VALID), env, { clientIp: `10.0.${i >> 8}.${i & 255}` });
    if (res.status === 202) accepted += 1;
  }
  assert.equal(accepted, 6000);
});

const REQUEST_ID = '0b7c1f0e-5a53-4f0e-9d5e-1b1f6f0a7c11';
const lookUp = (id) => new Request(`http://proxy.test/v1/submissions/${id}`);

test('同一個 requestId 同時送出多次也只付費一次，而且不重複計次', async () => {
  let paid = 0;
  let answer;
  const answered = new Promise((resolve) => { answer = resolve; });
  const handle = createHandler({ fetchImpl: async () => { paid += 1; await answered; return jsonResponse({ id: 'job-9' }); } });
  const env = { ...LOOSE, DAILY_LIMIT: '1' };
  const first = handle(post({ ...VALID, requestId: REQUEST_ID }), env);
  const second = await handle(post({ ...VALID, requestId: REQUEST_ID }), env);
  assert.equal(second.status, 409);
  assert.deepEqual(await second.json(), { error: 'submission_pending' });
  assert.deepEqual(await (await handle(lookUp(REQUEST_ID), env)).json(), { status: 'pending' });

  answer();
  assert.deepEqual(await (await first).json(), { id: 'job-9' });
  const again = await handle(post({ ...VALID, requestId: REQUEST_ID }), env);
  assert.equal(again.status, 202);
  assert.deepEqual(await again.json(), { id: 'job-9' });
  assert.deepEqual(await (await handle(lookUp(REQUEST_ID), env)).json(), { status: 'accepted', id: 'job-9' });
  assert.equal(paid, 1);
});

test('被上限擋下或 FASHN 拒絕的 requestId 不留登記，可以重送', async () => {
  const handle = createHandler(fakeFetch(jsonResponse({ error: 'x' }, 500), jsonResponse({ id: 'job-1' })));
  const send = (env) => handle(post({ ...VALID, requestId: REQUEST_ID }), env);
  assert.equal((await send(LOOSE)).status, 502);
  const unknown = await handle(lookUp(REQUEST_ID), LOOSE);
  assert.equal(unknown.status, 404);
  assert.deepEqual(await unknown.json(), { error: 'unknown_submission' });
  assert.equal((await send({ ...LOOSE, DAILY_LIMIT: '1' })).status, 429);
  assert.equal((await send(LOOSE)).status, 202);
});

test('requestId 太短或格式不對就拒絕，不付費', async () => {
  const { fetchImpl, calls } = fakeFetch();
  const handle = createHandler({ fetchImpl });
  for (const requestId of ['abc', 5, {}, `${REQUEST_ID}/../x`, 'a'.repeat(65)]) {
    const res = await handle(post({ ...VALID, requestId }), LOOSE);
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: 'invalid_request_id' });
  }
  assert.equal((await handle(lookUp('abc'), LOOSE)).status, 400);
  assert.equal(calls.length, 0);
});

test('登記簿故障時不付費；付費後才故障則照常回傳編號', async () => {
  const { fetchImpl, calls } = fakeFetch(jsonResponse({ id: 'job-1' }));
  const down = async () => { throw new Error('durable object down'); };
  const send = (submissions) => createHandler({ fetchImpl })(post({ ...VALID, requestId: REQUEST_ID }), LOOSE, { submissions });
  assert.equal((await send({ claim: down })).status, 503);
  assert.equal(calls.length, 0);
  assert.equal((await send({ claim: async () => null, settle: down })).status, 202);
  assert.deepEqual(logs().at(-1), { code: 'submission_not_settled' });
});
