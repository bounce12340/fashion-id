/**
 * The ONLY place that reads process.env.
 *
 * EXPO_PUBLIC_* values are inlined into the JS bundle and are therefore public.
 * Never put a secret (e.g. the FASHN API key) in an EXPO_PUBLIC_* variable —
 * secrets live in the proxy under server/.
 */
interface RawEnv {
  tryOnProxyUrl: string | undefined;
  privacyPolicyUrl: string | undefined;
  termsUrl: string | undefined;
  showOutfits: string | undefined;
}

function cleanUrl(value: string | undefined, allowHttp = false): string | null {
  const trimmed = value?.trim() ?? '';
  const pattern = allowHttp ? /^https?:\/\/[^\s/]+\S*$/i : /^https:\/\/[^\s/]+\S*$/i;
  return pattern.test(trimmed) ? trimmed : null;
}

export function parseEnv(raw: RawEnv, isProduction: boolean) {
  return {
    /**
     * Base URL of the try-on proxy (see server/README.md). null = try-on disabled in this build.
     * Plain http only works in development (proxy on the local network): body photos must never leave a
     * released app unencrypted.
     */
    tryOnProxyUrl: cleanUrl(raw.tryOnProxyUrl, !isProduction)?.replace(/\/+$/, '') ?? null,
    /** null = the settings screen hides the link. */
    privacyPolicyUrl: cleanUrl(raw.privacyPolicyUrl),
    termsUrl: cleanUrl(raw.termsUrl),
    /** Off by default: the bundled catalog still contains placeholder products. */
    showOutfits: raw.showOutfits?.trim() === '1',
  };
}

// Expo only inlines the literal form `process.env.EXPO_PUBLIC_X`, so each one is spelled out here.
export const env = parseEnv(
  {
    tryOnProxyUrl: process.env.EXPO_PUBLIC_TRYON_PROXY_URL,
    privacyPolicyUrl: process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL,
    termsUrl: process.env.EXPO_PUBLIC_TERMS_URL,
    showOutfits: process.env.EXPO_PUBLIC_SHOW_OUTFITS,
  },
  process.env.NODE_ENV === 'production',
);
