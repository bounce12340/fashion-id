# Fashion ID

Expo (SDK 54) + expo-router + TypeScript app。使用者在 onboarding 建立「Fashion ID」（身體尺寸、身體比例、風格標籤、選填的正/側/背面照片），之後使用四個分頁：My ID、虛擬試穿（FASHN `tryon-v1.6`）、尺碼查詢、穿搭推薦，以及設定頁。支援 5 種介面語言（en / zhTW / zhCN / ko / ja）。

## 快速開始

```bash
npm ci                      # 不需要 --legacy-peer-deps
cp .env.example .env        # 填入 EXPO_PUBLIC_TRYON_PROXY_URL（見下方）
npm start                   # Expo dev server（npm run android / npm run ios）

npm run typecheck           # tsc --noEmit（strict）
npm test                    # jest（domain / try-on client / i18n / 架構規則）+ node --test（proxy）
```

需求：Node 20.19+（CI 使用 Node 22）。

### 啟動試穿 proxy（本機）

FASHN API key **只存在 proxy**，不會進入 App bundle。

```bash
cp server/.env.example server/.env          # 在 server/.env 填入 FASHN_API_KEY（已被 .gitignore 忽略）
node --env-file=server/.env server/node.mjs # 或：FASHN_API_KEY=... npm run proxy
curl http://localhost:8787/health           # {"ok":true}
```

接著在專案根目錄的 `.env` 設定（手機要連得到，所以用電腦的區網 IP；Android 模擬器用 `10.0.2.2`）：

```
EXPO_PUBLIC_TRYON_PROXY_URL=http://192.168.1.20:8787
```

Proxy 的 API、Cloudflare Worker 部署方式與上線前待辦見 [`server/README.md`](server/README.md)。部署只能手動觸發，push 或合併不會自動部署。

## 環境變數

| 變數 | 位置 | 說明 |
| --- | --- | --- |
| `EXPO_PUBLIC_TRYON_PROXY_URL` | App（`.env`） | 試穿 proxy 的 base URL。**公開值**（會被打包進 bundle）。留空則試穿功能顯示「尚未設定」。 |
| `FASHN_API_KEY` | Proxy（`server/.env` 或 Worker secret） | FASHN 金鑰。**機密**，絕不可使用 `EXPO_PUBLIC_` 前綴。 |
| `PORT` | Proxy | Node adapter 監聽埠，預設 `8787`。 |
| `RATE_LIMIT_PER_MINUTE` | Proxy | 每個 client IP 每分鐘可送出的試穿次數，預設 `6`。 |
| `DAILY_LIMIT` | Proxy | 所有 client 合計每個 UTC 日可送出的試穿次數，預設 `100`。每次都是一筆 FASHN 費用。 |
| `ALLOWED_ORIGIN` | Proxy | 選填，瀏覽器 client 才需要的 CORS origin。 |

> 舊版的 `EXPO_PUBLIC_FASHN_API_KEY` 已移除。若你曾用它打包過任何 build，請到 FASHN 後台**輪替該金鑰**。

## 架構

```
┌──────────────────────────────────────────────────────────────────────┐
│ app/                expo-router 路由（畫面）。只組合下層，不含商業邏輯   │
│   (onboarding)/ (tabs)/ settings edit-profile manage-photos share-id │
└───────────────┬──────────────────────────────────────────────────────┘
                │ 使用
┌───────────────▼───────────┐   ┌──────────────────┐   ┌──────────────┐
│ src/ui/   共用元件         │   │ src/state/       │   │ src/i18n/    │
│ MeasurementsForm          ├──►│ ProfileProvider  │   │ translations │
│ PhotoSlots                │   │ OnboardingDraft  │   │ format/labels│
│ TryOnConsentModal         │   └────────┬─────────┘   └──────┬───────┘
└───────────────┬───────────┘            │                    │
                │                        ▼                    ▼
                │            ┌───────────────────────────────────────┐
                └───────────►│ src/services/   所有副作用             │
                             │ storage (AsyncStorage)                │
                             │ files   (expo-file-system)            │
                             │ device  (picker/media/share/clipboard)│
                             │ tryon/  (proxy client + 輪詢)          │──► server/ proxy ──► FASHN
                             └───────────────┬───────────────────────┘
                                             ▼
┌──────────────────────────────────────────────────────────────────────┐
│ src/domain/   純 TypeScript：types, measurements, sizing, profile,    │
│               fashionId, tryon, catalog, url                         │
└──────────────────────────────────────────────────────────────────────┘
  src/data/（種子目錄 → domain）   src/config/env.ts   src/theme/colors.ts
```

### 目錄

| 路徑 | 職責 |
| --- | --- |
| `app/` | 路由與畫面。讀 state / 呼叫 service，樣式沿用原設計。 |
| `src/domain/` | 純邏輯與型別：尺寸驗證與單位換算、尺碼推薦、Profile 建立/編輯/儲存格式解析、Fashion ID、試穿錯誤型別、目錄解析。 |
| `src/services/` | 副作用：`storage.ts`（AsyncStorage：profile / 語言 / 試穿同意）、`files.ts`（照片持久化、base64、下載）、`device.ts`（選圖、存相簿、分享、剪貼簿、開連結）、`tryon/`（proxy client）。 |
| `src/state/` | React context：`ProfileProvider`（單一 profile 來源，所有畫面即時同步）、`OnboardingDraft`。 |
| `src/ui/` | 跨畫面共用元件。 |
| `src/i18n/` | `Translations` 介面 + 5 個語系表、`LanguageProvider`、`format.ts`（佔位符與 domain 值 → 文案）。 |
| `src/data/` | 種子目錄 JSON 與型別化存取。 |
| `src/config/env.ts` | **唯一**讀取 `process.env` 的地方。 |
| `server/` | 零相依的試穿 proxy（Node / Cloudflare Worker 共用同一個 handler）。 |
| `tests/` | 專案層級測試：架構規則、翻譯一致性、種子資料完整性。 |

### 相依規則（由 `tests/project.test.ts` 自動檢查，違反會讓 `npm test` 失敗）

| 層 | 可以 import | 不可以 |
| --- | --- | --- |
| `src/domain` | 只能 import domain 內的相對路徑 | React、React Native、Expo、任何 `@/` 其他層 |
| `src/config`、`src/theme` | 無 | 其他層 |
| `src/data` | `domain` | 其他層 |
| `src/services` | `domain`、`config`、`services` | `react`（不得有 hook / 元件）、`state`、`ui`、`i18n` |
| `src/i18n` | `domain`、`services` | `state`、`ui` |
| `src/state` | `domain`、`services` | `ui`、`i18n` |
| `src/ui` | `domain`、`i18n`、`theme`、`state`、`services` | 直接使用 IO SDK |
| `app/` | 以上全部 | 直接 import `AsyncStorage` / `expo-file-system` / `expo-media-library` / `expo-sharing` / `expo-clipboard` / `expo-image-picker`，或直接呼叫 `fetch()` |

另外：`process.env` 只能出現在 `src/config/env.ts`；client 程式碼中不得出現 `EXPO_PUBLIC_*KEY/SECRET/TOKEN` 或 `api.fashn.ai`。

### 為什麼是這個架構（相對於 `refactor/architecture` 分支）

沿用了該分支的方向（`app/` 只放路由、`src/{domain,services,data,i18n,theme,config}`、`@/` alias），並補上它缺的三件事：

1. **`src/state`**：原本每個畫面各自 `loadProfile()`，編輯後其他分頁不會更新，也是「編輯 = 重跑 onboarding」這個 bug 的根源。現在只有 `ProfileProvider` 持有 profile，建立與編輯是兩個不同的操作。
2. **`src/ui`**：尺寸表單與照片欄位被 onboarding 與設定頁共用，避免複製貼上。
3. **可執行的規則**：相依規則寫成測試，而不是只寫在文件裡。

Domain 的回傳值是結構化資料（例如尺碼推薦回傳各部位的 `within/above/below`，驗證回傳錯誤代碼），文案一律在 i18n 層產生，所以 domain 可以不依賴語言就被測試。

## 重要行為

- **試穿流程**：畫面 → `services/tryon`（把本機圖片轉成 data URL）→ proxy `POST /v1/tryon` → 每 3 秒輪詢 `GET /v1/tryon/:id`。輪詢會檢查 HTTP 狀態、容忍最多 3 次連續的暫時性錯誤、3 分鐘逾時、驗證輸出為 https URL，並支援 `AbortSignal`（畫面卸載或按「取消」時中止）。切換分頁**不會**中止：分頁仍掛載，回來時可看到結果。
- **同意機制**：第一次試穿前顯示揭露視窗（照片會上傳並交由第三方 FASHN AI 處理），同意後才送出並記錄（含版本號）。可在設定頁撤回；刪除帳號時一併清除。
- **照片**：從 image-picker 快取複製到 `documentDirectory/profile-photos/`；儲存時只記檔名（iOS 更新後絕對路徑會變）。舊版存的快取 URI 會在載入時自動搬移，檔案已不存在則移除該參照。刪除帳號會刪掉整個資料夾。
- **編輯個人資料**：設定 → 編輯尺寸，使用同一個表單但走 `updateProfile`，Fashion ID 與照片不變。
- **尺寸驗證**：必填、必須是數字（接受 `36,5` 與全形數字）、依單位檢查合理範圍；錯誤訊息有 5 語系。切換單位會換算已輸入的值。
- **分享 ID**：QR code 與分享文字只包含 Fashion ID，不含尺寸與照片。

## 相依套件（本次新增）與理由

| 套件 | 類型 | 理由 |
| --- | --- | --- |
| `expo-file-system` | dependency | 把個人照片從會被系統清除的快取搬到 document 目錄、讀取 base64、下載試穿結果。原本只是 `expo` 的間接相依，直接使用就必須明確宣告。 |
| `expo-clipboard` | dependency | 設定頁「複製 ID」真的寫入剪貼簿。 |
| `react-dom`（固定 `19.1.0`） | dependency | 修正 `npm ci` 的 ERESOLVE：`expo-router` 等套件有 optional peer `react-dom@*`，npm 自動解析成 19.2.x，而它要求 `react@^19.2`，與 SDK 54 的 `react@19.1.0` 衝突。固定為與 react 相同版本即可解決。 |
| `jest`、`ts-jest`、`@types/jest` | devDependency | 單元測試。選擇純 Jest + ts-jest（Node 環境）而非 `jest-expo`：被測的都是純模組，不需要 RN preset 與 native mock，速度快、設定少。 |
| `@types/node` | devDependency | 測試（`fs`/`path`）與 `process.env` 的型別。 |

同時調整：`@types/react` 由 `^19.2.14` 改為 `~19.1.10`（對齊 react 19.1），`expo`、`expo-router` 以 `npx expo install --fix` 對齊 SDK 54 建議版本。已安裝但原本沒用到的 `expo-media-library`、`expo-sharing`、`react-native-qrcode-svg` 現在分別用於存相簿、分享圖片、QR code。Proxy 沒有任何 npm 相依。

## 發布 iOS（App Store）

用 EAS 在雲端打包，不需要 Mac，也不需要另外寫 Swift。設定在 `app.json`（`ios.bundleIdentifier` = `com.joshtsai.fashionid`）與 `eas.json`。

```bash
npx eas-cli login                          # Expo 帳號
npx eas-cli init                           # 第一次：建立 EAS 專案，會把 projectId 寫回 app.json
npx eas-cli env:set production --name EXPO_PUBLIC_TRYON_PROXY_URL --value https://<你的 worker 網址> --visibility plaintext
npx eas-cli build --platform ios --profile production   # 會要求登入 Apple 開發者帳號並建立憑證
npx eas-cli submit --platform ios --profile production  # 上傳到 App Store Connect / TestFlight
```

- `eas.json` 的 `production` 會自動遞增 build number；版本號來源是 EAS（`appVersionSource: remote`）。
- `ITSAppUsesNonExemptEncryption` 設為 `false`：App 只使用系統提供的 HTTPS，沒有自帶加密。
- `ios.supportsTablet` 目前是 `true`，送審時需要 iPad 截圖，審查也會看 iPad 版面；不打算支援 iPad 就改成 `false`。
- 以上流程尚未實際執行過（需要 owner 的 Expo 與 Apple 帳號）。

## 尚未完成 / 已知缺口（Remaining gaps）

需要 owner 決定或後續處理的事項：

1. **Proxy 沒有身分驗證**：任何知道 URL 的人都能消耗 FASHN 額度。目前以用量上限控制花費：每 IP 每分鐘限流加全站每日上限，計數存在 Cloudflare KV（併發時可能略為超出）；另請在 FASHN 後台設花費上限。真正的 client 驗證（帳號系統、App Attest / Play Integrity）尚未實作。
2. **Proxy 正式網址尚未設進 App**：Worker 用 GitHub Actions 的「Deploy try-on proxy」手動部署並同步 FASHN 金鑰（見 `server/README.md`）。部署後仍需由 owner 把正式 HTTPS URL 設成 EAS build 的 `EXPO_PUBLIC_TRYON_PROXY_URL`。
3. **金鑰輪替**：舊版曾把金鑰放在 `EXPO_PUBLIC_FASHN_API_KEY`，凡是用過的金鑰都應視為外洩並輪替。
4. **商品「連結」其實需要是圖片網址**：FASHN 的 `garment_image` 需要圖片；貼上商品頁網址（Amazon/Zara 頁面）目前會原樣轉送，多半會失敗。要支援商品頁需在 proxy 端擷取商品圖（另一個功能）。
5. **未在實機驗證**：本次驗證為 typecheck、單元測試與 `expo export` bundling；選圖、存相簿、分享、檔案搬移等原生流程尚未在 iOS/Android 實機或模擬器上跑過。
6. **隱私權政策 / 服務條款 / 通知設定**：設定頁顯示為停用 +「即將推出」。同意視窗的文案屬工程草稿，需法務審閱；FASHN 的資料保存政策需確認後寫入隱私權政策。
7. **資料只在本機**：沒有帳號與雲端同步；「匯出資料」是透過系統分享面板輸出 JSON（不含照片檔）；Fashion ID 為隨機產生、未向任何後端註冊，無法保證全域唯一，品牌端也還無法「查詢」這個 ID。
8. **尺碼查詢只用內建美國標準尺碼表**：尚未使用目錄中各單品的 `measurements`，也不支援自訂尺碼表。
9. **Web 不支援**：檔案系統、相簿等為原生 API，且未安裝 `react-native-web`；`npm run web` 已移除。
10. **目錄內容未翻譯**：穿搭名稱、商品名稱是資料（英文），不在 UI 翻譯表內；價格固定以 `$` 顯示；聯盟連結為佔位用的 Amazon 首頁。
11. **iOS 權限說明文字**（`app.json` plugins）目前只有英文。
12. **無 UI / E2E 測試**：測試涵蓋 domain、try-on client、proxy、翻譯與架構規則；畫面元件沒有 render 測試。
