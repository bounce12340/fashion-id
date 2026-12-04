import { TryOnError } from '@/domain/tryon';
import type { GarmentCategory } from '@/domain/tryon';
import { isHttpsUrl } from '@/domain/url';

/**
 * Client for the try-on proxy (server/). It never talks to FASHN directly and never sees an API key.
 *
 *   POST {baseUrl}/v1/tryon        { modelImage, garmentImage, category } -> { id }
 *   GET  {baseUrl}/v1/tryon/{id}   -> { status: 'pending' | 'completed' | 'failed', output?: string[], error?: string }
 *
 * This file is dependency-free (fetch / sleep / clock are injected) so it can be unit tested in Node.
 */

export interface TryOnRequest {
  /** `data:image/...;base64,...` or an https URL. */
  modelImage: string;
  /** `data:image/...;base64,...` or an https URL. */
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
  /** How many consecutive transient polling failures (network, 5xx, 429) are tolerated. */
  maxTransientFailures?: number;
}

export interface TryOnClient {
  readonly configured: boolean;
  /** Resolves with the https URL of the generated image. Rejects with a TryOnError. */
  run(request: TryOnRequest, options?: { signal?: AbortSignal }): Promise<string>;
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isTransientStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

export function createTryOnClient(options: TryOnClientOptions): TryOnClient {
  const {
    baseUrl,
    fetchFn = (url, init) => fetch(url, init),
    sleep = abortableSleep,
    now = () => Date.now(),
    pollIntervalMs = 3000,
    timeoutMs = 180_000,
    maxTransientFailures = 3,
  } = options;

  async function requestJson(
    url: string,
    init: { method: string; body?: string },
    signal?: AbortSignal,
  ): Promise<Record<string, unknown>> {
    if (signal?.aborted) throw new TryOnError('aborted');

    let response: FetchResponseLike;
    try {
      response = await fetchFn(url, {
        method: init.method,
        headers: init.body ? { 'Content-Type': 'application/json', Accept: 'application/json' } : { Accept: 'application/json' },
        body: init.body,
        signal,
      });
    } catch (error) {
      if (signal?.aborted) throw new TryOnError('aborted');
      throw new TryOnError('network', error instanceof Error ? error.message : undefined, true);
    }

    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const detail = isRecord(payload) && typeof payload.error === 'string' ? payload.error : undefined;
      throw new TryOnError(
        'server',
        `HTTP ${response.status}${detail ? ` ${detail}` : ''}`,
        isTransientStatus(response.status),
      );
    }
    if (!isRecord(payload)) throw new TryOnError('invalid_response', 'body is not a JSON object');
    return payload;
  }

  async function run(request: TryOnRequest, { signal }: { signal?: AbortSignal } = {}): Promise<string> {
    if (!baseUrl) throw new TryOnError('not_configured');

    // Submitting is not idempotent (each call starts a paid generation), so it is never retried.
    const submitted = await requestJson(
      `${baseUrl}/v1/tryon`,
      { method: 'POST', body: JSON.stringify(request) },
      signal,
    );
    const jobId = submitted.id;
    if (typeof jobId !== 'string' || jobId === '') throw new TryOnError('invalid_response', 'missing job id');

    const statusUrl = `${baseUrl}/v1/tryon/${encodeURIComponent(jobId)}`;
    const deadline = now() + timeoutMs;
    let transientFailures = 0;

    for (;;) {
      await sleep(pollIntervalMs, signal);
      if (now() > deadline) throw new TryOnError('timeout');

      let job: Record<string, unknown>;
      try {
        job = await requestJson(statusUrl, { method: 'GET' }, signal);
      } catch (error) {
        const retryable = error instanceof TryOnError && error.transient;
        if (retryable && ++transientFailures <= maxTransientFailures) continue;
        throw error;
      }
      transientFailures = 0;

      if (job.status === 'pending') continue;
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

  return { configured: Boolean(baseUrl), run };
}
