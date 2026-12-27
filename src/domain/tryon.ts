import { isHttpsUrl, isImageFileUrl } from './url';

export const GARMENT_CATEGORIES = ['tops', 'bottoms', 'dresses', 'outerwear'] as const;
export type GarmentCategory = (typeof GARMENT_CATEGORIES)[number];

// ── Errors ───────────────────────────────────────────────────────────────────

export type TryOnErrorCode =
  | 'not_configured' // no proxy URL in this build
  | 'network' // no connection to the server
  | 'unconfirmed' // submit got no answer and the server could not be asked yet whether the job exists
  | 'rate_limited' // too many requests from this device in the last minute
  | 'daily_limit' // personal or app-wide daily quota used up
  | 'busy' // provider or limiter temporarily overloaded
  | 'image_too_large'
  | 'invalid_image' // an image could not be read or was rejected
  | 'no_product_image' // the product page has no usable picture
  | 'server' // proxy / provider answered with any other error
  | 'invalid_response' // unexpected payload shape
  | 'failed' // the provider reported that generation failed
  | 'timeout' // no answer in time; an accepted job may still finish
  | 'aborted'; // cancelled by the user

export class TryOnError extends Error {
  readonly code: TryOnErrorCode;
  /** True when repeating the same status check may succeed (network blips, 5xx, 429). */
  readonly transient: boolean;
  /** The proxy's own error code, if the proxy answered. */
  readonly proxyError?: string;

  constructor(code: TryOnErrorCode, detail?: string, transient = false, proxyError?: string) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'TryOnError';
    this.code = code;
    this.transient = transient;
    this.proxyError = proxyError;
    Object.setPrototypeOf(this, TryOnError.prototype);
  }
}

export function isTryOnError(error: unknown): error is TryOnError {
  return error instanceof TryOnError || (error instanceof Error && error.name === 'TryOnError');
}

const CODE_BY_PROXY_ERROR = new Map<string, TryOnErrorCode>([
  ['rate_limited', 'rate_limited'],
  ['ip_daily_limit_reached', 'daily_limit'],
  ['daily_limit_reached', 'daily_limit'],
  ['payload_too_large', 'image_too_large'],
  ['invalid_image', 'invalid_image'],
  ['no_product_image', 'no_product_image'],
  ['upstream_busy', 'busy'],
  ['limiter_unavailable', 'busy'],
]);

/** Maps an error answer of the proxy (`{ error }` + HTTP status) to a TryOnError. */
export function tryOnErrorFromResponse(status: number, proxyError?: string): TryOnError {
  let code = CODE_BY_PROXY_ERROR.get(proxyError ?? '');
  // The hosting platform can answer 413/429 itself, without our JSON body.
  if (!code && proxyError === undefined) {
    if (status === 413) code = 'image_too_large';
    if (status === 429) code = 'rate_limited';
  }
  const detail = `HTTP ${status}${proxyError ? ` ${proxyError}` : ''}`;
  return new TryOnError(code ?? 'server', detail, status === 429 || status >= 500, proxyError);
}

// ── Shop link ────────────────────────────────────────────────────────────────

/** The link behind the "shop" button: only for product pages, never for a bare image file. */
export function shopUrlFor(garmentUrl: string): string | null {
  const url = garmentUrl.trim();
  return isHttpsUrl(url) && !isImageFileUrl(url) ? url : null;
}

// ── Pending job (survives an app restart) ────────────────────────────────────

/** A try-on that was sent and is probably paid for, but whose result has not been received yet. */
export interface PendingTryOn {
  /** Chosen by the app before sending; the server never pays twice for the same one. */
  requestId: string;
  /** Job id, or null while the server has not confirmed the submission. */
  id: string | null;
  /** Epoch milliseconds. */
  startedAt: number;
  shopUrl: string | null;
}

export const PENDING_TRYON_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function storedShopUrl(value: unknown): string | null {
  return typeof value === 'string' && isHttpsUrl(value) ? value : null;
}

/** Returns null for malformed or expired records. */
export function parsePendingTryOn(raw: unknown, now: number): PendingTryOn | null {
  if (!isRecord(raw)) return null;
  const { requestId, id, startedAt } = raw;
  if (typeof requestId !== 'string' || requestId === '') return null;
  if (id !== null && (typeof id !== 'string' || id === '')) return null;
  if (typeof startedAt !== 'number' || !Number.isFinite(startedAt)) return null;
  // Math.abs: after the clock is set back, a record "from the future" must not live forever.
  if (Math.abs(now - startedAt) > PENDING_TRYON_MAX_AGE_MS) return null;
  return { requestId, id, startedAt, shopUrl: storedShopUrl(raw.shopUrl) };
}

// ── History ──────────────────────────────────────────────────────────────────

export interface TryOnHistoryEntry {
  id: string;
  /** File name inside the history folder (absolute paths change between iOS app updates). */
  fileName: string;
  /** Epoch milliseconds. */
  createdAt: number;
  shopUrl: string | null;
}

export const MAX_TRYON_HISTORY = 20;

/** Newest first. Malformed entries are dropped. */
export function parseTryOnHistory(raw: unknown): TryOnHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((value: unknown): TryOnHistoryEntry[] => {
      if (!isRecord(value)) return [];
      const { id, fileName, createdAt } = value;
      if (typeof id !== 'string' || id === '') return [];
      // A plain file name only, so a damaged list can never point outside the history folder.
      if (typeof fileName !== 'string' || !/^[\w-]+\.\w+$/.test(fileName)) return [];
      if (typeof createdAt !== 'number' || !Number.isFinite(createdAt)) return [];
      return [{ id, fileName, createdAt, shopUrl: storedShopUrl(value.shopUrl) }];
    })
    .sort((a, b) => b.createdAt - a.createdAt);
}

/** Adds an entry (replacing one with the same id) and reports which old entries no longer fit. */
export function addHistoryEntry(
  entries: readonly TryOnHistoryEntry[],
  entry: TryOnHistoryEntry,
  max = MAX_TRYON_HISTORY,
): { entries: TryOnHistoryEntry[]; removed: TryOnHistoryEntry[] } {
  const others = entries.filter((existing) => existing.id !== entry.id);
  const replaced = entries.filter((existing) => existing.id === entry.id);
  const byNewest = (a: TryOnHistoryEntry, b: TryOnHistoryEntry) => b.createdAt - a.createdAt;
  others.sort(byNewest);
  // The new entry always stays, even if the clock was set back and it looks older than all others.
  const kept = [entry, ...others.slice(0, max - 1)].sort(byNewest);
  // Callers delete the files of removed entries, so never report a file that is still in use.
  const removed = [...replaced, ...others.slice(max - 1)].filter((old) => !kept.some((k) => k.fileName === old.fileName));
  return { entries: kept, removed };
}

// ── Reporting a result ───────────────────────────────────────────────────────

export const REPORT_REASONS = ['inappropriate', 'wrong_body', 'offensive', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const MAX_REPORT_COMMENT_LENGTH = 500;

export interface TryOnReport {
  /** Job id of the reported result, if known. */
  id?: string;
  reason: ReportReason;
  comment?: string;
}

/** Trims the comment to what the proxy accepts and leaves out empty fields. */
export function normalizeReport(report: TryOnReport): TryOnReport {
  const comment = report.comment
    ?.trim()
    .slice(0, MAX_REPORT_COMMENT_LENGTH)
    // The cut may split an emoji; a lone surrogate is not valid text.
    .replace(/[\uD800-\uDBFF]$/, '');
  return { ...(report.id ? { id: report.id } : {}), reason: report.reason, ...(comment ? { comment } : {}) };
}
