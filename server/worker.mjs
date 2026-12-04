/**
 * Cloudflare Worker entry for the try-on proxy.
 * Set the key as a secret (never in wrangler.toml):  npx wrangler secret put FASHN_API_KEY
 */
import { createHandler } from './handler.mjs';

const handle = createHandler();

export default {
  fetch(request, env) {
    // TRYON_LIMITS is the KV namespace holding the usage counters (see wrangler.toml).
    return handle(request, env, {
      clientIp: request.headers.get('cf-connecting-ip') ?? undefined,
      store: env.TRYON_LIMITS,
    });
  },
};
