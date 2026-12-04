/**
 * The ONLY place that reads process.env.
 *
 * EXPO_PUBLIC_* values are inlined into the JS bundle and are therefore public.
 * Never put a secret (e.g. the FASHN API key) in an EXPO_PUBLIC_* variable —
 * secrets live in the proxy under server/.
 */
function cleanUrl(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed.replace(/\/+$/, '') : null;
}

export const env = {
  /** Base URL of the try-on proxy (see server/README.md). null = try-on disabled in this build. */
  tryOnProxyUrl: cleanUrl(process.env.EXPO_PUBLIC_TRYON_PROXY_URL),
} as const;
