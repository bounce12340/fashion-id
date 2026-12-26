import { TryOnError, isTryOnError, shopUrlFor } from '@/domain/tryon';
import type { GarmentCategory, PendingTryOn } from '@/domain/tryon';
import type { TryOnHistory } from './history';
import type { TryOnClient } from './tryOnClient';

/**
 * One try-on from the picked photos to the saved result, including continuing after an app restart.
 * Everything with side effects is injected for unit tests.
 */

export type GarmentSource = { kind: 'file'; uri: string } | { kind: 'url'; url: string };

export interface RunTryOnInput {
  modelPhotoUri: string;
  garment: GarmentSource;
  category: GarmentCategory;
}

export interface TryOnOutcome {
  /** Job id; pass it to `reportTryOn`. */
  id: string;
  /** Local file when the result was stored in the history, otherwise the provider's https URL. */
  imageUri: string;
  /** False = shown from the provider's URL only; the image is not in the history and expires there. */
  savedToHistory: boolean;
  createdAt: number;
  /** Product page to offer as "shop" link, or null. */
  shopUrl: string | null;
}

export interface TryOnSessionDeps {
  client: TryOnClient;
  /** Local photo -> data URL. */
  prepareImage(uri: string): Promise<string>;
  /** Random and unguessable: whoever knows it can look up the job. */
  createRequestId(): string;
  pending: {
    save(pending: PendingTryOn): Promise<void>;
    load(): Promise<PendingTryOn | null>;
    clear(): Promise<void>;
  };
  history: Pick<TryOnHistory, 'add'>;
  now?: () => number;
}

export interface TryOnSession {
  /** Starts a try-on. While one is already running, returns that one instead of paying for a second. */
  run(input: RunTryOnInput): Promise<TryOnOutcome>;
  /** Continues a job from before the app was closed or lost its connection. null = nothing to continue. */
  resume(): Promise<TryOnOutcome | null>;
  /** Stops the running try-on (it rejects with 'aborted') and forgets its job. */
  cancel(): Promise<void>;
}

/** The job may still finish, so it is worth asking again later. */
function canResumeAfter(error: unknown): boolean {
  return isTryOnError(error) && (error.transient || error.code === 'timeout');
}

export function createTryOnSession({ client, prepareImage, createRequestId, pending, history, now = Date.now }: TryOnSessionDeps): TryOnSession {
  let active: { controller: AbortController; promise: Promise<TryOnOutcome | null> } | null = null;

  /** Registers the work synchronously, so a second tap in the same frame already sees it. */
  function start<T extends TryOnOutcome | null>(work: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const controller = new AbortController();
    const promise = work(controller.signal).finally(() => {
      if (active?.controller === controller) active = null;
    });
    active = { controller, promise };
    return promise;
  }

  function throwIfAborted(signal: AbortSignal): void {
    if (signal.aborted) throw new TryOnError('aborted');
  }

  /** After a cancel the record is cleared by cancel() itself; it may already belong to a newer job. */
  async function forget(signal: AbortSignal): Promise<void> {
    if (!signal.aborted) await pending.clear().catch(() => undefined);
  }

  async function finish(job: PendingTryOn & { id: string }, signal: AbortSignal, checkNow: boolean): Promise<TryOnOutcome> {
    let url: string;
    try {
      url = await client.waitForResult(job.id, { signal, checkNow });
    } catch (error) {
      if (!canResumeAfter(error)) await forget(signal);
      throw error;
    }

    const createdAt = now();
    const result = { id: job.id, createdAt, shopUrl: job.shopUrl };
    let outcome: TryOnOutcome;
    try {
      const item = await history.add({ ...result, url }, signal);
      outcome = { ...result, imageUri: item.uri, savedToHistory: true };
    } catch {
      outcome = { ...result, imageUri: url, savedToHistory: false };
    }
    throwIfAborted(signal);
    // Only now: if the app is killed during the download, the job can still be picked up again.
    await pending.clear().catch(() => undefined);
    return outcome;
  }

  /** Best effort: not being able to resume later is no reason to give up on a try-on. */
  async function remember<T extends PendingTryOn>(job: T, signal: AbortSignal): Promise<T> {
    await pending.save(job).catch(() => undefined);
    if (signal.aborted) {
      await pending.clear().catch(() => undefined);
      throw new TryOnError('aborted');
    }
    return job;
  }

  async function run(input: RunTryOnInput): Promise<TryOnOutcome> {
    if (active) {
      // A resume that finds nothing resolves with null; only then does this call start its own try-on.
      const outcome = await active.promise;
      return outcome ?? run(input);
    }
    return start(async (signal) => {
      if (!client.configured) throw new TryOnError('not_configured');
      const { garment } = input;
      // One after the other: two decoded photos at once can exhaust memory on small phones.
      const modelImage = await prepareImage(input.modelPhotoUri);
      const garmentImage = garment.kind === 'url' ? garment.url.trim() : await prepareImage(garment.uri);
      throwIfAborted(signal);

      const requestId = createRequestId();
      const shopUrl = garment.kind === 'url' ? shopUrlFor(garment.url) : null;
      // Before sending: if the app or the connection dies during the submit, the paid job can still be found.
      const job = await remember({ requestId, id: null, startedAt: now(), shopUrl }, signal);

      let id: string | null;
      try {
        id = await client
          .submit({ requestId, modelImage, garmentImage, category: input.category }, { signal })
          .catch((error: unknown) => {
            if (isTryOnError(error) && error.code === 'unconfirmed') return client.findSubmission(requestId, { signal });
            throw error;
          });
        // The server never got it, so nothing was paid and trying again is safe.
        if (id === null) throw new TryOnError('network');
      } catch (error) {
        // Any other rejection means that no job exists.
        if (!isTryOnError(error) || error.code !== 'unconfirmed') await forget(signal);
        throw error;
      }
      return finish(await remember({ ...job, id }, signal), signal, false);
    });
  }

  return {
    run,

    resume() {
      if (active) return active.promise;
      return start(async (signal) => {
        if (!client.configured) return null;
        const job = await pending.load();
        throwIfAborted(signal);
        if (!job) return null;
        const id = job.id ?? (await client.findSubmission(job.requestId, { signal }));
        if (id === null) {
          await pending.clear();
          return null;
        }
        return finish(await remember({ ...job, id }, signal), signal, true);
      });
    },

    async cancel() {
      const running = active;
      active = null;
      running?.controller.abort();
      await pending.clear();
    },
  };
}
