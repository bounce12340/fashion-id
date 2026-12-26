import { TryOnError } from '@/domain/tryon';
import type { PendingTryOn } from '@/domain/tryon';
import type { TryOnClient } from '../tryOnClient';
import { createTryOnSession } from '../tryOnSession';
import type { RunTryOnInput } from '../tryOnSession';

const OUTPUT = 'https://cdn.example.com/result.png';
const PAGE = 'https://shop.example.com/dress';
const INPUT: RunTryOnInput = { modelPhotoUri: 'file:///me.heic', garment: { kind: 'url', url: ` ${PAGE} ` }, category: 'dresses' };

/** Waits like the real client: resolves when told to, rejects when aborted. */
function deferredResult() {
  let resolve: (url: string) => void = () => {};
  const waitForResult: TryOnClient['waitForResult'] = (_id, options) =>
    new Promise((res, reject) => {
      resolve = res;
      options?.signal?.addEventListener('abort', () => reject(new TryOnError('aborted')));
    });
  return { waitForResult, resolve: (url: string) => resolve(url) };
}

function setup(clientOverrides: Partial<TryOnClient> = {}, pendingJob: PendingTryOn | null = null) {
  const store = { pending: pendingJob };
  const client = {
    configured: true,
    submit: jest.fn(async () => 'job-1'),
    findSubmission: jest.fn(async (): Promise<string | null> => null),
    waitForResult: jest.fn(async () => OUTPUT),
    run: jest.fn(),
    report: jest.fn(),
    ...clientOverrides,
  };
  const pending = {
    save: jest.fn(async (job: PendingTryOn) => { store.pending = job; }),
    load: jest.fn(async () => store.pending),
    clear: jest.fn(async () => { store.pending = null; }),
  };
  const history = {
    add: jest.fn(async ({ url: _url, ...entry }: { id: string; url: string; createdAt: number; shopUrl: string | null }) => ({
      ...entry, fileName: 'tryon-5.png', uri: 'file:///docs/tryon-history/tryon-5.png',
    })),
  };
  const session = createTryOnSession({
    client, pending, history, prepareImage: async (uri) => `data:image/jpeg;base64,${uri}`, now: () => 5, createRequestId: () => 'request-1',
  });
  return { session, client, pending, history, store };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('run', () => {
  it('submits, remembers the job while it runs and returns the stored file', async () => {
    const job = deferredResult();
    const { session, client, store } = setup({ waitForResult: job.waitForResult });
    const running = session.run(INPUT);
    await flush();
    expect(client.submit).toHaveBeenCalledWith(
      { requestId: 'request-1', modelImage: 'data:image/jpeg;base64,file:///me.heic', garmentImage: PAGE, category: 'dresses' },
      expect.anything(),
    );
    expect(store.pending).toEqual({ requestId: 'request-1', id: 'job-1', startedAt: 5, shopUrl: PAGE });
    job.resolve(OUTPUT);
    await expect(running).resolves.toEqual({
      id: 'job-1', createdAt: 5, shopUrl: PAGE, savedToHistory: true, imageUri: 'file:///docs/tryon-history/tryon-5.png',
    });
    expect(store.pending).toBeNull();
  });

  it('has no shop link for a picked photo', async () => {
    const { session } = setup();
    const outcome = await session.run({ ...INPUT, garment: { kind: 'file', uri: 'file:///shirt.png' } });
    expect(outcome.shopUrl).toBeNull();
  });

  it('shows the remote image when storing it fails', async () => {
    const { session, history, store } = setup();
    history.add.mockRejectedValue(new Error('no space'));
    await expect(session.run(INPUT)).resolves.toMatchObject({ imageUri: OUTPUT, savedToHistory: false });
    expect(store.pending).toBeNull();
  });

  it('still delivers a paid job when the pending record cannot be written', async () => {
    const { session, pending } = setup();
    pending.save.mockRejectedValue(new Error('storage'));
    await expect(session.run(INPUT)).resolves.toMatchObject({ id: 'job-1' });
  });

  it('pays only once for a double tap', async () => {
    const { session, client } = setup();
    const [a, b] = await Promise.all([session.run(INPUT), session.run(INPUT)]);
    expect(a).toEqual(b);
    expect(client.submit).toHaveBeenCalledTimes(1);
  });

  it('is not swallowed by a resume that finds nothing', async () => {
    const { session, client } = setup();
    const [resumed, ran] = await Promise.all([session.resume(), session.run(INPUT)]);
    expect(resumed).toBeNull();
    expect(ran.id).toBe('job-1');
    expect(client.submit).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['timeout', new TryOnError('timeout'), true],
    ['lost connection', new TryOnError('network', undefined, true), true],
    ['failed generation', new TryOnError('failed'), false],
    ['unknown job', new TryOnError('server', 'HTTP 404'), false],
  ])('after a %s the job can be resumed: %p', async (_name, error, kept) => {
    const { session, store } = setup({ waitForResult: async () => { throw error; } });
    await expect(session.run(INPUT)).rejects.toBe(error);
    expect(store.pending !== null).toBe(kept);
  });

  describe('when the submit is not answered', () => {
    const submit = async () => { throw new TryOnError('unconfirmed'); };

    it('has stored the request beforehand and continues with the job the server started', async () => {
      const { session, pending } = setup({ submit, findSubmission: async () => 'job-7' });
      await expect(session.run(INPUT)).resolves.toMatchObject({ id: 'job-7' });
      expect(pending.save.mock.calls.map(([job]) => job.id)).toEqual([null, 'job-7']);
    });

    it('reports a plain network error when the server never started it', async () => {
      const { session, store } = setup({ submit, findSubmission: async () => null });
      await expect(session.run(INPUT)).rejects.toMatchObject({ code: 'network' });
      expect(store.pending).toBeNull();
    });

    it('keeps the request for later when the server cannot be asked', async () => {
      const { session, store } = setup({ submit, findSubmission: submit });
      await expect(session.run(INPUT)).rejects.toMatchObject({ code: 'unconfirmed' });
      expect(store.pending).toMatchObject({ requestId: 'request-1', id: null });
    });
  });

  it('forgets the request when the server rejects it', async () => {
    const { session, client, store } = setup({ submit: async () => { throw new TryOnError('daily_limit', undefined, true); } });
    await expect(session.run(INPUT)).rejects.toMatchObject({ code: 'daily_limit' });
    expect(client.findSubmission).not.toHaveBeenCalled();
    expect(store.pending).toBeNull();
  });

  it('rejects with not_configured without touching the photos', async () => {
    const { session, client } = setup({ configured: false });
    await expect(session.run(INPUT)).rejects.toMatchObject({ code: 'not_configured' });
    expect(client.submit).not.toHaveBeenCalled();
  });
});

describe('resume', () => {
  const JOB: PendingTryOn = { requestId: 'request-0', id: 'old', startedAt: 1, shopUrl: null };

  it('continues a stored job without paying again', async () => {
    const { session, client, store } = setup({}, JOB);
    await expect(session.resume()).resolves.toMatchObject({ id: 'old', savedToHistory: true });
    expect(client.waitForResult).toHaveBeenCalledWith('old', expect.objectContaining({ checkNow: true }));
    expect(client.submit).not.toHaveBeenCalled();
    expect(store.pending).toBeNull();
  });

  it('looks up a try-on whose submit was never answered', async () => {
    const { session, client } = setup({ findSubmission: jest.fn(async () => 'found') }, { ...JOB, id: null });
    await expect(session.resume()).resolves.toMatchObject({ id: 'found' });
    expect(client.findSubmission).toHaveBeenCalledWith('request-0', expect.anything());
    expect(client.submit).not.toHaveBeenCalled();
  });

  it('forgets a try-on that never reached the server', async () => {
    const { session, client, store } = setup({}, { ...JOB, id: null });
    await expect(session.resume()).resolves.toBeNull();
    expect(client.waitForResult).not.toHaveBeenCalled();
    expect(store.pending).toBeNull();
  });

  it('keeps an unanswered try-on while the server cannot be asked', async () => {
    const findSubmission = async () => { throw new TryOnError('unconfirmed'); };
    const { session, store } = setup({ findSubmission }, { ...JOB, id: null });
    await expect(session.resume()).rejects.toMatchObject({ code: 'unconfirmed' });
    expect(store.pending).toEqual({ ...JOB, id: null });
  });

  it('follows the running try-on instead of polling twice', async () => {
    const { session, client } = setup();
    const running = session.run(INPUT);
    await expect(session.resume()).resolves.toEqual(await running);
    expect(client.waitForResult).toHaveBeenCalledTimes(1);
  });
});

describe('cancel', () => {
  it('stops the running job, forgets it and allows a new one', async () => {
    const job = deferredResult();
    const { session, client, store, history } = setup({ waitForResult: job.waitForResult });
    const running = session.run(INPUT);
    await flush();
    const cancelled = expect(running).rejects.toMatchObject({ code: 'aborted' });
    await session.cancel();
    await cancelled;
    expect(store.pending).toBeNull();
    expect(history.add).not.toHaveBeenCalled();

    client.waitForResult = jest.fn(async () => OUTPUT);
    await expect(session.run(INPUT)).resolves.toMatchObject({ id: 'job-1' });
  });

  it('leaves no record when cancelled right after the submit was accepted', async () => {
    let cancelling: Promise<void> | undefined;
    const { session, store } = setup({
      submit: async () => {
        cancelling = session.cancel();
        return 'job-1';
      },
    });
    await expect(session.run(INPUT)).rejects.toMatchObject({ code: 'aborted' });
    await cancelling;
    expect(store.pending).toBeNull();
  });
});
