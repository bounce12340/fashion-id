# Try-on proxy

A tiny, dependency-free proxy that keeps the FASHN API key on the server. The app only knows this
proxy's URL (`EXPO_PUBLIC_TRYON_PROXY_URL`); it never sees the key.

| File | Purpose |
| --- | --- |
| `handler.mjs` | The whole proxy: validation, rate limit, FASHN calls, response normalisation (web-standard `Request`/`Response`). |
| `node.mjs` | Node 18+ HTTP adapter (local dev / any Node host). |
| `worker.mjs` + `wrangler.toml` | Cloudflare Worker entry + example config. |
| `handler.test.mjs` | Tests (`node --test`), run by `npm test`. |

## API

| Method | Path | Body / result |
| --- | --- | --- |
| `GET` | `/health` | `{ "ok": true }` |
| `POST` | `/v1/tryon` | `{ modelImage, garmentImage, category }` → `202 { id }`. Images are `data:image/(jpeg\|png\|webp);base64,...` or `https://` URLs. `category`: `tops \| bottoms \| dresses \| outerwear` (anything else → FASHN `auto`). |
| `GET` | `/v1/tryon/:id` | `{ status: "pending" }`, `{ status: "completed", output: [url] }` or `{ status: "failed", error }` |

Errors are JSON `{ "error": "<code>" }` with a matching HTTP status (400, 404, 413, 429, 500, 502).

## Run locally

```bash
cp server/.env.example server/.env        # put your FASHN key in server/.env (git-ignored)
node --env-file=server/.env server/node.mjs
# or: FASHN_API_KEY=... npm run proxy
curl http://localhost:8787/health
```

Then point the app at it in `.env` — use your computer's LAN IP so a phone can reach it:

```
EXPO_PUBLIC_TRYON_PROXY_URL=http://192.168.1.20:8787
```

## Deploy (not done by this repo)

Cloudflare Workers example:

```bash
cd server
npx wrangler secret put FASHN_API_KEY
npx wrangler deploy
```

## Before production

- **Authentication**: the proxy is currently open to anyone who knows its URL. Add real client
  authentication (user accounts, App Attest / Play Integrity) — a shared token bundled in the app is not a secret.
- **Rate limiting** is in-memory and per process/isolate. Use a shared store (KV, Durable Objects, Redis).
- Serve it over **HTTPS**; release builds on Android/iOS block cleartext HTTP.
- Decide a retention policy: this proxy stores nothing, but FASHN processes the images.
