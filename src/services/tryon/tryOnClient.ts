import { TryOnError, isTryOnError, normalizeReport, tryOnErrorFromResponse } from '@/domain/tryon';
import type { GarmentCategory, TryOnReport } from '@/domain/tryon';
import { isHttpsUrl } from '@/domain/url';

/**
 * Client for the try-on proxy (server/). It never talks to FASHN directly and never sees an API key.
 *
 *   POST {baseUrl}/v1/tryon        { modelImage, garmentImage, category, requestId } -> { id }
 *   GET  {baseUrl}/v1/submissions/{requestId} -> { status: 'pending' } | { status: 'accepted', id }, or 404 unknown_submission
 *   GET  {baseUrl}/v1/tryon/{id}   -> { status: 'pending' | 'completed' | 'failed', output?: string[], error?: string }
 *   POST {baseUrl}/v1/reports      { id?, reason, comment? } -> { ok: true }
 *
 * This file is dependency-free (fetch / sleep / clock are injected) so it can be unit tested in Node.
 */

export interface TryOnRequest {
  /** Random and unique per try-on. The proxy pays at most once for it, and `findSubmission` looks it up. */
  requestId: string;
  /** `data:image/...;base64,...` or an https URL. */
  modelImage: string;
  /** `data:image/...;base64,...`, or the https URL of an image or a product page. */
  garmentImage: string;
  category: GarmentCategory;
}

export interface FetchResponseLike {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export type FetchLike = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal },
) => Promise<FetchResponseLike>;

export interface TryOnClientOptions {
  baseUrl: string | null;
  fetchFn?: FetchLike;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  now?: () => number;
  pollIntervalMs?: number;
  /** Total time allowed for polling before giving up. */
  timeoutMs?: number;
  /** Limit for the submit request, which uploads the photos. */
  submitTimeoutMs?: number;
  /** Limit for every other request (status check, report). */
  requestTimeoutMs?: number;
  /** How many consecutive transient polling failures (network, 5xx, 429) are tolerated. */
  maxTransientFailures?: number;
}

export interface TryOnClient {
  readonly configured: boolean;
  /**
   * Starts a (paid) generation and resolves with its job id. Never retried.
   * Rejects with 'unconfirmed' when no usable answer arrives, because the job may have been accepted
   * anyway; `findSubmission` then tells.
   */
  submit(request: TryOnRequest, options?: { signal?: AbortSignal }): Promise<string>;
  /**
   * Finds out what became of an unconfirmed submit: its job id, or null when the server never started it
   * (nothing was paid). Rejects with 'unconfirmed' while that cannot be determined.
   */
  findSubmission(requestId: string, options?: { signal?: AbortSignal }): Promise<string | null>;
  /**
   * Polls a job until it is done and resolves with the https URL of the generated image.
   * `checkNow` skips the first pause (resuming a job that is probably finished).
   */
  waitForResult(jobId: string, options?: { signal?: AbortSignal; checkNow?: boolean }): Promise<string>;
  /** `submit` + `waitForResult`. */
  run(request: TryOnRequest, options?: { signal?: AbortSignal }): Promise<string>;
  /** Reports a generated image to the operator. */
  report(report: TryOnReport): Promise<void>;
}

export function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new TryOnError('aborted'));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new TryOnError('aborted'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Runs `task` with a signal that fires when the caller aborts or after `ms`, whichever comes first.
 * React Native has no AbortSignal.any / AbortSignal.timeout, hence the manual wiring.
 */
export function withTimeout<T>(
  ms: number,
  signal: AbortSignal | undefined,
  task: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new TryOnError('aborted'));
      return;
    }
    const controller = new AbortController();
    const cleanUp = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    // Reject before aborting, so the task's own abort error cannot win the race.
    const onAbort = () => {
      cleanUp();
      reject(new TryOnError('aborted'));
      controller.abort();
    };
    const timer = setTimeout(() => {
      cleanUp();
      reject(new TryOnError('timeout', `no answer within ${ms} ms`, true));
      controller.abort();
    }, ms);
    signal?.addEventListener('abort', onAbort);
    task(controller.signal).then(resolve, reject).finally(cleanUp);
  });
}

const MAX_SUBMISSION_CHECKS = 5;

/** No answer, or an answer that did not come from the proxy itself: the request may have got through. */
function mayHaveBeenAccepted(error: TryOnError): boolean {
  if (error.code === 'network' || error.code === 'timeout' || error.code === 'invalid_response') return true;
  return error.code === 'server' && error.transient && error.proxyError === undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function createTryOnClient(options: TryOnClientOptions): TryOnClient {
  const {
    baseUrl,
    fetchFn = (url, init) => fetch(url, init),
    sleep = abortableSleep,
    now = () => Date.now(),
    pollIntervalMs = 3000,
    timeoutMs = 180_000,
    submitTimeoutMs = 60_000,
    requestTimeoutMs = 20_000,
    maxTransientFailures = 3,
  } = options;

  function requestJson(
    path: string,
    init: { method: string; body?: string; timeoutMs: number },
    signal?: AbortSignal,
  ): Promise<Record<string, unknown>> {
    return withTimeout(init.timeoutMs, signal, async (requestSignal) => {
      if (!baseUrl) throw new TryOnError('not_configured');

      let response: FetchResponseLike;
      try {
        response = await fetchFn(`${baseUrl}${path}`, {
          method: init.method,
          headers: init.body ? { 'Content-Type': 'application/json', Accept: 'application/json' } : { Accept: 'application/json' },
          body: init.body,
          signal: requestSignal,
        });
      } catch (error) {
        throw new TryOnError('network', error instanceof Error ? error.message : undefined, true);
      }

      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      if (!response.ok) {
        throw tryOnErrorFromResponse(
          response.status,
          isRecord(payload) && typeof payload.error === 'string' ? payload.error : undefined,
        );
      }
      if (!isRecord(payload)) throw new TryOnError('invalid_response', 'body is not a JSON object');
      return payload;
    });
  }

  async function submit(request: TryOnRequest, { signal }: { signal?: AbortSignal } = {}): Promise<string> {
    const submitted = await requestJson(
      '/v1/tryon',
      { method: 'POST', body: JSON.stringify(request), timeoutMs: submitTimeoutMs },
      signal,
    ).catch((error: unknown) => {
      throw isTryOnError(error) && mayHaveBeenAccepted(error) ? new TryOnError('unconfirmed', error.message) : error;
    });
    if (typeof submitted.id !== 'string' || submitted.id === '') throw new TryOnError('unconfirmed', 'missing job id');
    return submitted.id;
  }

  async function findSubmission(requestId: string, { signal }: { signal?: AbortSignal } = {}): Promise<string | null> {
    let unknownAnswers = 0;
    for (let check = 0; check < MAX_SUBMISSION_CHECKS; check++) {
      if (check > 0) await sleep(pollIntervalMs, signal);
      try {
        const found = await requestJson(
          `/v1/submissions/${encodeURIComponent(requestId)}`,
          { method: 'GET', timeoutMs: requestTimeoutMs },
          signal,
        );
        unknownAnswers = 0;
        if (found.status === 'accepted' && typeof found.id === 'string' && found.id !== '') return found.id;
      } catch (error) {
        if (!isTryOnError(error) || error.code === 'aborted') throw error;
        // Asked twice: the submit may still have been on its way when the connection broke.
        if (error.proxyError !== 'unknown_submission') unknownAnswers = 0;
        else if (++unknownAnswers === 2) return null;
      }
    }
    throw new TryOnError('unconfirmed');
  }

  async function waitForResult(
    jobId: string,
    { signal, checkNow = false }: { signal?: AbortSignal; checkNow?: boolean } = {},
  ): Promise<string> {
    const deadline = now() + timeoutMs;
    let transientFailures = 0;
    let pause = !checkNow;

    for (;;) {
      if (pause) await sleep(pollIntervalMs, signal);
      pause = true;
      // Read before the check: the phone may have slept past the deadline while the job finished, so
      // "too late" only counts once a check made after the deadline still says "pending".
      const isLastCheck = now() > deadline;

      let job: Record<string, unknown>;
      try {
        job = await requestJson(
          `/v1/tryon/${encodeURIComponent(jobId)}`,
          { method: 'GET', timeoutMs: requestTimeoutMs },
          signal,
        );
      } catch (error) {
        const retryable = error instanceof TryOnError && error.transient;
        if (retryable && ++transientFailures <= maxTransientFailures) continue;
        throw error;
      }
      transientFailures = 0;

      if (job.status === 'pending') {
        if (isLastCheck) throw new TryOnError('timeout');
        continue;
      }
      if (job.status === 'failed') {
        throw new TryOnError('failed', typeof job.error === 'string' ? job.error : undefined);
      }
      if (job.status === 'completed') {
        const first: unknown = Array.isArray(job.output) ? job.output[0] : undefined;
        if (typeof first !== 'string' || !isHttpsUrl(first)) {
          throw new TryOnError('invalid_response', 'completed without an https output URL');
        }
        return first;
      }
      throw new TryOnError('invalid_response', `unknown status ${String(job.status)}`);
    }
  }

  async function run(request: TryOnRequest, runOptions?: { signal?: AbortSignal }): Promise<string> {
    return waitForResult(await submit(request, runOptions), runOptions);
  }

  async function report(input: TryOnReport): Promise<void> {
    await requestJson('/v1/reports', {
      method: 'POST',
      body: JSON.stringify(normalizeReport(input)),
      timeoutMs: requestTimeoutMs,
    });
  }

  return { configured: Boolean(baseUrl), submit, findSubmission, waitForResult, run, report };
}
