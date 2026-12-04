export const GARMENT_CATEGORIES = ['tops', 'bottoms', 'dresses', 'outerwear'] as const;
export type GarmentCategory = (typeof GARMENT_CATEGORIES)[number];

export type TryOnErrorCode =
  | 'not_configured' // no proxy URL in this build
  | 'network' // request never reached the server
  | 'server' // proxy / provider answered with an error status
  | 'invalid_response' // unexpected payload shape
  | 'failed' // the provider reported that generation failed
  | 'timeout' // gave up polling
  | 'aborted'; // cancelled by the caller (AbortSignal)

export class TryOnError extends Error {
  readonly code: TryOnErrorCode;
  /** True when retrying the same request may succeed (network blips, 5xx, 429). */
  readonly transient: boolean;

  constructor(code: TryOnErrorCode, detail?: string, transient = false) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'TryOnError';
    this.code = code;
    this.transient = transient;
    Object.setPrototypeOf(this, TryOnError.prototype);
  }
}

export function isTryOnError(error: unknown): error is TryOnError {
  return error instanceof TryOnError || (error instanceof Error && error.name === 'TryOnError');
}
