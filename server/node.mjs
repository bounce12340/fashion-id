/**
 * 試穿 proxy 的 Node adapter（本機開發或任何 Node 主機）。需要 Node 20+。
 *
 *   FASHN_API_KEY=... node server/node.mjs
 *   node --env-file=server/.env server/node.mjs      （Node 20.6+）
 */
import { createServer } from 'node:http';
import { createHandler } from './handler.mjs';

const MAX_BODY_BYTES = 16 * 1024 * 1024;
const port = Number(process.env.PORT) || 8787;
const env = {
  FASHN_API_KEY: process.env.FASHN_API_KEY,
  RATE_LIMIT_PER_MINUTE: process.env.RATE_LIMIT_PER_MINUTE,
  PER_IP_DAILY_LIMIT: process.env.PER_IP_DAILY_LIMIT,
  DAILY_LIMIT: process.env.DAILY_LIMIT,
  ALLOWED_ORIGIN: process.env.ALLOWED_ORIGIN,
};
const handle = createHandler();
/** 沒有資料庫，回報印到 stdout，由主機的紀錄保存。 */
const reports = { put: async (key, value) => console.log(`${key} ${value}`) };

if (!env.FASHN_API_KEY) {
  console.warn('[tryon-proxy] FASHN_API_KEY is not set — /v1/tryon will answer 500 until it is.');
}

const server = createServer(async (req, res) => {
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        res.writeHead(413, { 'content-type': 'application/json' }).end('{"error":"payload_too_large"}');
        return;
      }
      chunks.push(chunk);
    }

    const headers = new Headers();
    for (const name of ['content-type', 'origin']) {
      const value = req.headers[name];
      if (typeof value === 'string') headers.set(name, value);
    }
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
    const request = new Request(`http://${req.headers.host ?? 'localhost'}${req.url ?? '/'}`, {
      method: req.method,
      headers,
      body: hasBody ? Buffer.concat(chunks) : undefined,
    });

    const response = await handle(request, env, { clientIp: req.socket.remoteAddress, reports });
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    res.writeHead(500, { 'content-type': 'application/json' }).end('{"error":"internal_error"}');
  }
});

server.listen(port, () => {
  console.log(`[tryon-proxy] listening on http://localhost:${port}`);
});
