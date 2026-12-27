/**
 * 試穿 proxy 的 Cloudflare Worker 進入點。
 * 金鑰要設成 secret，不可寫進 wrangler.toml：  npx wrangler secret put FASHN_API_KEY
 */
import { DurableObject } from 'cloudflare:workers';
import { createHandler } from './handler.mjs';
import { claimSubmission, consumeLimits, deleteExpired, findSubmission, settleSubmission } from './usageCounter.mjs';

const CLEANUP_INTERVAL_MS = 3_600_000;

/** 全站共用一個 instance：用量計數與付費請求的登記都經過它，才能精確限制花費，也不會重複付費。 */
export class UsageCounter extends DurableObject {
  /** @param {import('./usageCounter.mjs').Limit[]} limits */
  async consume(limits) {
    const code = consumeLimits(this.ctx.storage.kv, limits, Date.now());
    await this.scheduleCleanup();
    return code;
  }

  /** @param {string} requestId */
  find(requestId) {
    return findSubmission(this.ctx.storage.kv, requestId, Date.now());
  }

  /** @param {string} requestId */
  async claim(requestId) {
    const existing = claimSubmission(this.ctx.storage.kv, requestId, Date.now());
    await this.scheduleCleanup();
    return existing;
  }

  /** @param {string} requestId @param {string | null} jobId */
  settle(requestId, jobId) {
    settleSubmission(this.ctx.storage.kv, requestId, jobId, Date.now());
  }

  async scheduleCleanup() {
    const { storage } = this.ctx;
    if ((await storage.getAlarm()) === null) await storage.setAlarm(Date.now() + CLEANUP_INTERVAL_MS);
  }

  async alarm() {
    if (deleteExpired(this.ctx.storage.kv, Date.now())) {
      await this.ctx.storage.setAlarm(Date.now() + CLEANUP_INTERVAL_MS);
    }
  }
}

const handle = createHandler();

export default {
  fetch(request, env, ctx) {
    const counter = env.USAGE_COUNTER.get(env.USAGE_COUNTER.idFromName('global'));
    const response = handle(request, env, {
      clientIp: request.headers.get('cf-connecting-ip') ?? undefined,
      limiter: counter,
      submissions: counter,
      reports: env.TRYON_LIMITS,
    });
    // App 斷線時 Cloudflare 會取消請求；已經付費的試穿仍要把編號記下來，App 才查得回來。
    ctx.waitUntil(response);
    return response;
  },
};
