import { TryOnError } from '@/domain/tryon';
import type { TryOnErrorCode } from '@/domain/tryon';
import { abortableSleep, createTryOnClient } from '../tryOnClient';
import type { FetchLike, FetchResponseLike } from '../tryOnClient';

const BASE = 'https://proxy.example.com';
const REQUEST = { modelImage: 'data:image/jpeg;base64,AAAA', garmentImage: 'https://shop.example.com/a.jpg', category: 'tops' } as const;
const OUTPUT = 'https://cdn.fashn.ai/result.png';

function res(body: unknown, status = 200): FetchResponseLike {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

/** Scripted fetch: each call consumes the next entry (a response or an error to throw). */
function scriptedFetch(script: Array<FetchResponseLike | Error>) {
  const calls: Array<{ url: string; method?: string; body?: string }> = [];
  const fetchFn: FetchLike = async (url, init) => {
    calls.push({ url, method: init?.method, body: init?.body });
    const next = script.shift();
    if (!next) throw new Error('unexpected fetch call');
    if (next instanceof Error) throw next;
    return next;
  };
  return { fetchFn, calls };
}

const noSleep = async () => {};

async function expectCode(promise: Promise<unknown>, code: TryOnErrorCode) {
  await expect(promise).rejects.toBeInstanceOf(TryOnError);
  await expect(promise).rejects.toMatchObject({ code });
}

describe('createTryOnClient', () => {
  it('reports not_configured when there is no proxy URL (and never calls fetch)', async () => {
    const { fetchFn, calls } = scriptedFetch([]);
    const client = createTryOnClient({ baseUrl: null, fetchFn });
    expect(client.configured).toBe(false);
    await expectCode(client.run(REQUEST), 'not_configured');
    expect(calls).toHaveLength(0);
  });

  it('submits, polls until completed and returns the output URL', async () => {
    const { fetchFn, calls } = scriptedFetch([
      res({ id: 'job 1' }, 202),
      res({ status: 'pending' }),
      res({ status: 'pending' }),
      res({ status: 'completed', output: [OUTPUT] }),
    ]);
    const client = createTryOnClient({ baseUrl: BASE, fetchFn, sleep: noSleep });

    await expect(client.run(REQUEST)).resolves.toBe(OUTPUT);
    expect(calls).toHaveLength(4);
    expect(calls[0]).toMatchObject({ url: `${BASE}/v1/tryon`, method: 'POST' });
    expect(JSON.parse(calls[0].body ?? '')).toEqual(REQUEST);
    expect(calls[1]).toMatchObject({ url: `${BASE}/v1/tryon/job%201`, method: 'GET' });
  });

  it('never sends an Authorization header or API key', async () => {
    const seen: Array<Record<string, string> | undefined> = [];
    const fetchFn: FetchLike = async (_url, init) => {
      seen.push(init?.headers);
      return seen.length === 1 ? res({ id: 'j' }) : res({ status: 'completed', output: [OUTPUT] });
    };
    await createTryOnClient({ baseUrl: BASE, fetchFn, sleep: noSleep }).run(REQUEST);
    for (const headers of seen) {
      expect(Object.keys(headers ?? {}).map((k) => k.toLowerCase())).not.toContain('authorization');
    }
  });

  it('fails fast when the submit request is rejected (no retry of a paid call)', async () => {
    const { fetchFn, calls } = scriptedFetch([res({ error: 'rate_limited' }, 429)]);
    const client = createTryOnClient({ baseUrl: BASE, fetchFn, sleep: noSleep });
    await expectCode(client.run(REQUEST), 'server');
    expect(calls).toHaveLength(1);
  });

  it('rejects a submit response without a job id', async () => {
    const { fetchFn } = scriptedFetch([res({})]);
    await expectCode(createTryOnClient({ baseUrl: BASE, fetchFn, sleep: noSleep }).run(REQUEST), 'invalid_response');
  });

  it('checks the HTTP status while polling: a 4xx aborts immediately', async () => {
    const { fetchFn, calls } = scriptedFetch([res({ id: 'j' }), res({ error: 'not_found' }, 404)]);
    await expectCode(createTryOnClient({ baseUrl: BASE, fetchFn, sleep: noSleep }).run(REQUEST), 'server');
    expect(calls).toHaveLength(2);
  });

  it('tolerates transient polling failures (network, 5xx) and then succeeds', async () => {
    const { fetchFn, calls } = scriptedFetch([
      res({ id: 'j' }),
      new Error('socket hang up'),
      res({ error: 'upstream_error' }, 502),
      res({ status: 'completed', output: [OUTPUT] }),
    ]);
    const client = createTryOnClient({ baseUrl: BASE, fetchFn, sleep: noSleep, maxTransientFailures: 2 });
    await expect(client.run(REQUEST)).resolves.toBe(OUTPUT);
    expect(calls).toHaveLength(4);
  });

  it('gives up after too many consecutive transient failures', async () => {
    const { fetchFn } = scriptedFetch([res({ id: 'j' }), new Error('down'), new Error('down'), new Error('down')]);
    const client = createTryOnClient({ baseUrl: BASE, fetchFn, sleep: noSleep, maxTransientFailures: 2 });
    await expectCode(client.run(REQUEST), 'network');
  });

  it('surfaces a provider failure with its message', async () => {
    const { fetchFn } = scriptedFetch([res({ id: 'j' }), res({ status: 'failed', error: 'no pose found' })]);
    const promise = createTryOnClient({ baseUrl: BASE, fetchFn, sleep: noSleep }).run(REQUEST);
    await expectCode(promise, 'failed');
    await expect(promise).rejects.toThrow('no pose found');
  });

  it.each([
    ['empty output', { status: 'completed', output: [] }],
    ['missing output', { status: 'completed' }],
    ['non-https output', { status: 'completed', output: ['http://cdn.example.com/a.png'] }],
    ['non-string output', { status: 'completed', output: [42] }],
    ['unknown status', { status: 'weird' }],
  ])('guards against %s', async (_name, body) => {
    const { fetchFn } = scriptedFetch([res({ id: 'j' }), res(body)]);
    await expectCode(createTryOnClient({ baseUrl: BASE, fetchFn, sleep: noSleep }).run(REQUEST), 'invalid_response');
  });

  it('times out instead of polling forever', async () => {
    let clock = 0;
    const fetchFn: FetchLike = async (_url, init) => (init?.method === 'POST' ? res({ id: 'j' }) : res({ status: 'pending' }));
    const client = createTryOnClient({
      baseUrl: BASE,
      fetchFn,
      now: () => clock,
      sleep: async (ms) => { clock += ms; },
      pollIntervalMs: 1000,
      timeoutMs: 5000,
    });
    await expectCode(client.run(REQUEST), 'timeout');
    expect(clock).toBe(6000);
  });

  it('stops polling as soon as the AbortSignal fires', async () => {
    const controller = new AbortController();
    let polls = 0;
    const fetchFn: FetchLike = async (_url, init) => {
      if (init?.method === 'POST') return res({ id: 'j' });
      polls += 1;
      if (polls === 2) controller.abort();
      return res({ status: 'pending' });
    };
    const client = createTryOnClient({ baseUrl: BASE, fetchFn, pollIntervalMs: 1 });
    await expectCode(client.run(REQUEST, { signal: controller.signal }), 'aborted');
    expect(polls).toBe(2);
  });

  it('does nothing when the signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const { fetchFn, calls } = scriptedFetch([]);
    await expectCode(createTryOnClient({ baseUrl: BASE, fetchFn }).run(REQUEST, { signal: controller.signal }), 'aborted');
    expect(calls).toHaveLength(0);
  });

  it('maps a fetch rejection caused by abort to "aborted", not "network"', async () => {
    const controller = new AbortController();
    const fetchFn: FetchLike = async () => {
      controller.abort();
      throw new Error('The operation was aborted');
    };
    await expectCode(createTryOnClient({ baseUrl: BASE, fetchFn }).run(REQUEST, { signal: controller.signal }), 'aborted');
  });
});

describe('abortableSleep', () => {
  it('resolves after the delay', async () => {
    await expect(abortableSleep(1)).resolves.toBeUndefined();
  });

  it('rejects immediately when aborted mid-sleep', async () => {
    const controller = new AbortController();
    const sleeping = abortableSleep(60_000, controller.signal);
    controller.abort();
    await expect(sleeping).rejects.toMatchObject({ code: 'aborted' });
  });
});
