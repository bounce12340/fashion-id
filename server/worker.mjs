/**
 * 試穿 proxy 的 Cloudflare Worker 進入點。
 * 金鑰要設成 secret，不可寫進 wrangler.toml：  npx wrangler secret put FASHN_API_KEY
 */
import { DurableObject } from 'cloudflare:workers';
import { createHandler } from './handler.mjs';
import { consumeLimits, deleteExpired } from './usageCounter.mjs';

const CLEANUP_INTERVAL_MS = 3_600_000;

/** 全站共用一個 instance，所有用量計數都經過它，才能精確限制每日花費。 */
export class UsageCounter extends DurableObject {
  /** @param {import('./usageCounter.mjs').Limit[]} limits */
  async consume(limits) {
    const { storage } = this.ctx;
    const code = consumeLimits(storage.kv, limits, Date.now());
    if ((await storage.getAlarm()) === null) await storage.setAlarm(Date.now() + CLEANUP_INTERVAL_MS);
    return code;
  }

  async alarm() {
    if (deleteExpired(this.ctx.storage.kv, Date.now())) {
      await this.ctx.storage.setAlarm(Date.now() + CLEANUP_INTERVAL_MS);
    }
  }
}

const handle = createHandler();

export default {
  fetch(request, env) {
    return handle(request, env, {
      clientIp: request.headers.get('cf-connecting-ip') ?? undefined,
      limiter: env.USAGE_COUNTER.get(env.USAGE_COUNTER.idFromName('global')),
      reports: env.TRYON_LIMITS,
    });
  },
};
