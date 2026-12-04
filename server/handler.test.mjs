import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHandler } from './handler.mjs';

const ENV = { FASHN_API_KEY: 'test-key' };
const IMAGE = 'data:image/jpeg;base64,AAAA';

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

test('health check works without a key', async () => {
  const handle = createHandler(fakeFetch());
  const res = await handle(new Request('http://proxy.test/health'), {});
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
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

function fakeStore() {
  const data = new Map();
  const puts = [];
  return {
    data,
    puts,
    async get(key) {
      return data.has(key) ? data.get(key) : null;
    },
    async put(key, value, options) {
      puts.push({ key, value, options });
      data.set(key, value);
    },
  };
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

test('counters go to the shared store, so separate isolates share one limit', async () => {
  const store = fakeStore();
  const env = { ...ENV, DAILY_LIMIT: '1', RATE_LIMIT_PER_MINUTE: '50' };
  const isolateA = createHandler({ fetchImpl: fakeFetch(jsonResponse({ id: 'a' })).fetchImpl });
  const isolateB = createHandler({ fetchImpl: fakeFetch(jsonResponse({ id: 'b' })).fetchImpl });

  assert.equal((await isolateA(post({ modelImage: IMAGE, garmentImage: IMAGE }), env, { clientIp: '1.1.1.1', store })).status, 202);
  assert.equal((await isolateB(post({ modelImage: IMAGE, garmentImage: IMAGE }), env, { clientIp: '2.2.2.2', store })).status, 429);
  assert.ok(store.puts.every((put) => put.options.expirationTtl >= 60), 'KV rejects TTLs under 60 seconds');
});

test('a failing store refuses submissions instead of letting them through uncounted', async () => {
  const { fetchImpl, calls } = fakeFetch(jsonResponse({ id: 'a' }));
  const store = { get: async () => { throw new Error('kv down'); }, put: async () => {} };
  const res = await createHandler({ fetchImpl })(post({ modelImage: IMAGE, garmentImage: IMAGE }), ENV, { store });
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
