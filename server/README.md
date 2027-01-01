# 試穿 proxy

零相依的小型 proxy，讓 FASHN API key 只留在 server。App 只知道 proxy 的網址，
看不到金鑰。

| 檔案 | 用途 |
| --- | --- |
| `handler.mjs` | 主要邏輯：驗證、用量上限、呼叫 FASHN、整理回應、接收回報（web 標準 `Request`／`Response`）。 |
| `productImage.mjs` | 網址安全檢查，以及從商品頁擷取商品圖。 |
| `usageCounter.mjs` | 用量計數與付費請求的登記簿：讀取、判斷、寫入一次完成，並行時也不會超出上限或重複付費。 |
| `node.mjs` | Node 20+ 的 HTTP adapter（本機開發或任何 Node 主機）。 |
| `worker.mjs`、`wrangler.toml` | Cloudflare Worker 進入點與設定（計數用的 Durable Object、存回報的 KV、紀錄）。 |
| `*.test.mjs` | 測試，在 `server/` 執行 `node --test`。 |

## API

| Method | 路徑 | 內容與結果 |
| --- | --- | --- |
| `GET` | `/health` | `{ "ok": true, "configured": true }`；`configured` 表示是否已設定 FASHN 金鑰（不代表金鑰有效）。 |
| `POST` | `/v1/tryon` | `{ modelImage, garmentImage, category, requestId? }` → `202 { id }` |
| `GET` | `/v1/submissions/:requestId` | `{ status: "pending" }`、`{ status: "accepted", id }`，或 `404 unknown_submission` |
| `GET` | `/v1/tryon/:id` | `{ status: "pending" }`、`{ status: "completed", output: [url] }` 或 `{ status: "failed", error }` |
| `POST` | `/v1/reports` | `{ id?, reason, comment? }` → `202 { "ok": true }` |

- `modelImage`：`data:image/(jpeg\|png\|webp);base64,...` 或 `https://` 圖片網址。data URL 會檢查檔頭是否真的是這三種格式。
- `garmentImage`：同上，也可以是**商品頁網址**（見下一節）。
- `category`：`tops \| bottoms \| dresses \| outerwear`，其他值交給 FASHN 自動判斷。
- `requestId`：client 每次試穿產生一個新的隨機 UUID（32–64 字元）。同一個 `requestId` 只會付費一次；送出後沒收到回應時，
  用 `/v1/submissions/:requestId` 查試穿有沒有成立。知道它就能查到試穿編號，所以必須無法猜測。
  唯一涵蓋不到的是 proxy 與 FASHN 之間斷線：FASHN 沒有提供查詢方式，proxy 只能當作沒有成立。
- `reason`：`inappropriate \| wrong_body \| offensive \| other`；`comment` 最多 500 字。

### 商品頁網址

路徑以 `.jpg`／`.jpeg`／`.png`／`.webp` 結尾的網址直接交給 FASHN。其他網址由 proxy 先抓取：是圖片就轉送原網址；
是 HTML 就依序找 JSON-LD `Product` 的圖片、`og:image`、`twitter:image`。需要執行 JavaScript 才有內容、
要求登入或阻擋自動存取的商店會得到 `422 no_product_image`。

網址由使用者提供，所以只允許公開網域的 https 預設埠，不接受帳密、IP 位址或內部網域名稱；最多跟隨 3 次轉址，
每次都重新檢查；總逾時 8 秒，HTML 最多讀 1 MB。檢查的是網域名稱，不含 DNS 解析結果：若把 Node 版部署在
能連到內部服務的機器上，請另外用防火牆限制對外連線。

### 錯誤

錯誤一律是 `{ "error": "<code>" }`；FASHN 造成的錯誤另有 `upstreamStatus`（部署 workflow 依賴這個欄位）。

| HTTP | code | 意義 |
| --- | --- | --- |
| 400 | `invalid_json`、`invalid_image`、`invalid_id`、`invalid_request_id`、`invalid_report` | 請求內容不正確 |
| 404 | `not_found`、`unknown_submission` | 路徑不存在，或沒有這個 `requestId`（沒有付費） |
| 409 | `submission_pending` | 同一個 `requestId` 正在送往 FASHN |
| 413 | `payload_too_large` | 內容超過 15 MB |
| 422 | `no_product_image` | 抓不到商品頁，或頁面上沒有商品圖 |
| 429 | `rate_limited` | 每 IP 每分鐘上限 |
| 429 | `ip_daily_limit_reached` | 每 IP 每日上限（試穿與回報分開計算） |
| 429 | `daily_limit_reached` | 全站每日上限（試穿與回報分開計算） |
| 429 | `upstream_busy` | FASHN 的速率或並行上限，稍後可再試 |
| 500 | `server_not_configured`、`upstream_auth` | 沒有設定金鑰，或 FASHN 拒絕這把金鑰 |
| 500 | `internal_error` | proxy 內部錯誤 |
| 502 | `upstream_unreachable`、`upstream_error` | 連不上 FASHN，或 FASHN 回傳其他錯誤 |
| 503 | `out_of_credits` | FASHN 帳號額度用完，需要 owner 加值 |
| 503 | `limiter_unavailable` | 計數、登記或回報的儲存暫時無法使用 |

查詢試穿狀態時，FASHN 的錯誤一律是 `upstream_error`（FASHN 回 404 時 HTTP 也是 404，其餘為 502），用 `upstreamStatus` 區分。

## 用量上限

| 上限 | env | 預設 |
| --- | --- | --- |
| 每 IP 每分鐘送出試穿；回報另外計算，次數相同 | `RATE_LIMIT_PER_MINUTE` | 6 |
| 每 IP 每個 UTC 日的試穿 | `PER_IP_DAILY_LIMIT` | 20 |
| 全站每個 UTC 日的試穿 | `DAILY_LIMIT` | 100 |
| 每 IP 每個 UTC 日的回報 | 固定值 | 10 |
| 全站每個 UTC 日的回報 | 固定值 | 100 |
| 每 IP 每分鐘查詢狀態（App 每人每分鐘查詢 20 次） | 固定值 | 300 |

- IPv6 以 /64 網段計數。同一個 NAT 後面的使用者（公司、學校、部分行動網路）會共用個人上限。
- 每日上限只計有效的請求，而且在呼叫付費的 FASHN **之前**計；找不到商品圖不計。
- 在 Cloudflare 上，試穿的計數與回報的每日計數都經過同一個 Durable Object（`UsageCounter`），瞬間大量並行也不會超出上限。
  查詢狀態與回報的**每分鐘**次數不影響花費，只存在各 isolate 的記憶體。用 Node 執行時全部存在記憶體，重新啟動就歸零。
- 計數暫時無法使用時回 `503 limiter_unavailable`，不放行沒有計數的請求。
- 換 IP 就能避開個人上限，所以真正限制花費的是 `DAILY_LIMIT`。另外請在 FASHN 後台設花費上限，當作最後防線。
- Node 版以連線來源當作 client IP，不採信 `X-Forwarded-For`；放在 reverse proxy 後面時，所有使用者會被當成同一個 IP。

## 儲存的資料與紀錄

- **計數**（Durable Object）：key 含 client IP（IPv6 為 /64 網段）。每分鐘計數 2 分鐘後過期，每日計數 2 天後過期，過期後約一小時內刪除。
  Cloudflare 另外保留 30 天的還原紀錄（point-in-time recovery），無法關閉。
- **付費請求登記**（Durable Object）：`requestId` 與試穿編號的對應，保存 24 小時，不含 IP 與圖片。
- **回報**（KV）：key 為 `report:<時間>:<uuid>`，內容只有試穿編號、原因與意見，保存 90 天，不存 IP 與圖片。用 Node 執行時改為印到 stdout。
- **紀錄**：失敗時用 `console.error` 寫一行 JSON（`code`、`upstreamStatus`、`upstreamError`），不含圖片、金鑰、IP 或網址。
  `wrangler.toml` 已開啟 Workers Logs，並關閉會記下網址與 headers 的 invocation log。
- 圖片不會儲存在 proxy，但會交給 FASHN 處理。

查看回報（在 `server/` 執行）：

```bash
npx wrangler kv key list --binding TRYON_LIMITS --prefix report: --remote
npx wrangler kv key get --binding TRYON_LIMITS --remote "<上面列出的 key>"
```

## 本機執行

```bash
cp server/.env.example server/.env        # 在 server/.env 填入 FASHN 金鑰（已被 git 忽略）
node --env-file=server/.env server/node.mjs
# 或：FASHN_API_KEY=... node server/node.mjs
curl http://localhost:8787/health
```

`TRYON_PROXY` 只接受 https。要讓開發版 App 連到本機的 proxy，在 Xcode 的 scheme（Run → Arguments → Environment
Variables）同時設定以下兩項；只有 Debug 版會讀取，資料也存在獨立的暫存資料夾：

```
FASHION_ID_TEST_PROXY=http://localhost:8787
FASHION_ID_TEST_FOLDER=dev
```

## 部署

只能手動部署，push 或合併都不會觸發。

**GitHub Actions**：先加入以下 repository *secrets*（Settings → Secrets and variables → Actions → Secrets，不是
Variables），再到 **Actions → Deploy try-on proxy → Run workflow**，選 `main` 執行：

| Secret | 內容 |
| --- | --- |
| `FASHN_API_KEY` | FASHN API key |
| `CLOUDFLARE_API_TOKEN` | 具有 Workers 編輯權限的 API token（「Edit Cloudflare Workers」範本），不是 Global API Key |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare 帳號 ID |

Workflow 會部署 Worker、把金鑰存成 Worker secret，並確認 FASHN 接受這把金鑰（不會產生費用）。執行紀錄是公開的，
而 proxy 沒有身分驗證，所以 workflow 會遮蔽 Worker 網址。

**從自己的電腦**：

```bash
cd server
npx wrangler deploy
npx wrangler secret put FASHN_API_KEY
```

最後把 Worker 網址填進 `ios-native/Config/Local.xcconfig` 的 `TRYON_PROXY`。

## 正式上線前

- **身分驗證**：知道網址的人都能使用 proxy，目前只靠用量上限控制花費。真正的 client 驗證要靠帳號系統或
  App Attest；把共用 token 包進 App 並不算機密。
- 必須用 **HTTPS** 提供服務；App 只接受 https。
- 隱私權政策要涵蓋上方「儲存的資料與紀錄」，以及 FASHN 對圖片的保存方式。
