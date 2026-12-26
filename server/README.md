# Try-on proxy

A tiny, dependency-free proxy that keeps the FASHN API key on the server. The app only knows this
proxy's URL (`EXPO_PUBLIC_TRYON_PROXY_URL`); it never sees the key.

| File | Purpose |
| --- | --- |
| `handler.mjs` | The whole proxy: validation, rate limit, FASHN calls, response normalisation (web-standard `Request`/`Response`). |
| `node.mjs` | Node 18+ HTTP adapter (local dev / any Node host). |
| `worker.mjs` + `wrangler.toml` | Cloudflare Worker entry + config (includes the KV namespace for usage counters). |
| `handler.test.mjs` | Tests (`node --test`), run by `npm test`. |

## API

| Method | Path | Body / result |
| --- | --- | --- |
| `GET` | `/health` | `{ "ok": true }` |
| `POST` | `/v1/tryon` | `{ modelImage, garmentImage, category }` → `202 { id }`. Images are `data:image/(jpeg\|png\|webp);base64,...` or `https://` URLs. `category`: `tops \| bottoms \| dresses \| outerwear` (anything else → FASHN `auto`). |
| `GET` | `/v1/tryon/:id` | `{ status: "pending" }`, `{ status: "completed", output: [url] }` or `{ status: "failed", error }` |

Errors are JSON `{ "error": "<code>" }` with a matching HTTP status (400, 404, 413, 429, 500, 502, 503).

## Usage limits

| Limit | env | Default | When exceeded |
| --- | --- | --- | --- |
| Per client IP, per minute | `RATE_LIMIT_PER_MINUTE` | 6 | `429 rate_limited` |
| All clients together, per UTC day | `DAILY_LIMIT` | 100 | `429 daily_limit_reached` |

On Cloudflare the counters live in the `TRYON_LIMITS` KV namespace, so every isolate shares them. Under
Node they live in process memory. Only valid requests count towards the daily limit, and they count
before the paid FASHN call. If the store is unreachable, submissions get `503 limiter_unavailable`.

KV is eventually consistent and not atomic: a burst of concurrent requests can overshoot a limit a
little. Set a spend cap in the FASHN dashboard as the hard backstop.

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

## Deploy

Deployment is manual: pushing or merging never deploys.

**GitHub Actions** — add these repository *secrets* (Settings → Secrets and variables → Actions → Secrets, not
Variables), then run **Actions → Deploy try-on proxy → Run workflow** on `main`:

| Secret | Value |
| --- | --- |
| `FASHN_API_KEY` | FASHN API key |
| `CLOUDFLARE_API_TOKEN` | API token with Workers edit permission (the "Edit Cloudflare Workers" template), not the Global API Key |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account id |

The workflow deploys the Worker, copies the key into its secrets and checks that FASHN accepts it (free of
charge). It masks the Worker URL in the log, because the log is public and the proxy has no authentication.

**From your computer**:

```bash
cd server
npx wrangler deploy
npx wrangler secret put FASHN_API_KEY
```

Then set the Worker URL as `EXPO_PUBLIC_TRYON_PROXY_URL` in the EAS environments (see the root README).

## Before production

- **Authentication**: the proxy is currently open to anyone who knows its URL. Add real client
  authentication (user accounts, App Attest / Play Integrity) — a shared token bundled in the app is not a secret.
- **Usage limits** are approximate under concurrency (see above). For exact counting, move the counters to a Durable Object.
- Serve it over **HTTPS**; release builds on Android/iOS block cleartext HTTP.
- Decide a retention policy: this proxy stores nothing, but FASHN processes the images.
