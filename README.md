# Fashion ID

Expo（SDK 54）+ expo-router + TypeScript 的手機 App，支援 iPhone 與 Android。使用者在 onboarding 建立「Fashion ID」（身體尺寸、身體比例、風格標籤、選填的正／側／背面照片），之後可以：

- **虛擬試穿**：用自己的照片與衣服的商品頁、圖片連結或照片，經由自家 proxy 交給 FASHN `tryon-v1.6` 產生模擬圖。
- **尺碼查詢**：把自己的尺寸與內建的美國標準尺碼表，或自己輸入的店家尺碼表比對。
- **試穿紀錄、分享 ID、設定**：資料都存在裝置上，沒有帳號伺服器。

介面有 5 種語言（en / zhTW / zhCN / ko / ja），第一次啟動時跟隨裝置語言。

## 快速開始

需求：Node 20.19+（CI 使用 Node 22）。

```bash
npm ci                      # 不需要 --legacy-peer-deps
cp .env.example .env        # 填入 EXPO_PUBLIC_TRYON_PROXY_URL（見下方）
npm start                   # Expo dev server（或 npm run android / npm run ios）

npm run typecheck           # tsc --noEmit（strict）
npm test                    # 全部測試（見「測試」）
```

### 啟動試穿 proxy（本機）

FASHN API key **只存在 proxy**，不會進入 App bundle。每次送出試穿都會使用 FASHN 額度。

```bash
cp server/.env.example server/.env          # 在 server/.env 填入 FASHN_API_KEY（已被 .gitignore 忽略）
node --env-file=server/.env server/node.mjs # 或：FASHN_API_KEY=... npm run proxy
curl http://localhost:8787/health           # {"ok":true,"configured":true}
```

接著在專案根目錄的 `.env` 設定。手機要連得到，所以用電腦的區網 IP；Android 模擬器用 `10.0.2.2`：

```
EXPO_PUBLIC_TRYON_PROXY_URL=http://192.168.1.20:8787
```

Proxy 的 API、錯誤碼、用量上限與部署方式見 [`server/README.md`](server/README.md)。部署只能手動觸發，push 或合併不會自動部署。

## 環境變數

### App（`.env`，或 EAS 的環境變數）

`EXPO_PUBLIC_*` 在打包時寫進 bundle，都是**公開值**，不可放任何機密。

| 變數 | 說明 |
| --- | --- |
| `EXPO_PUBLIC_TRYON_PROXY_URL` | 試穿 proxy 的 base URL。留空時試穿頁說明此版本無法試穿，其他功能照常。正式版只接受 `https`。 |
| `EXPO_PUBLIC_PRIVACY_POLICY_URL` | 隱私權政策網址，顯示在設定頁與試穿同意畫面。留空就不顯示該連結。 |
| `EXPO_PUBLIC_TERMS_URL` | 服務條款網址，顯示在設定頁。留空就不顯示。 |
| `EXPO_PUBLIC_SHOW_OUTFITS` | 設成 `1` 才顯示穿搭分頁。預設隱藏，因為內建目錄是佔位資料。 |

`EXPO_PUBLIC_TRYON_PROXY_URL` 與 `EXPO_PUBLIC_PRIVACY_POLICY_URL` 是 production 建置的必填項目：缺少或不是 https 時，`scripts/check-release-env.mjs` 會讓 EAS 建置直接停止。

### Proxy（`server/.env`，或 Worker 的 secret／變數）

| 變數 | 預設 | 說明 |
| --- | --- | --- |
| `FASHN_API_KEY` | 無，必填 | FASHN 金鑰。**機密**，絕不可使用 `EXPO_PUBLIC_` 前綴。 |
| `RATE_LIMIT_PER_MINUTE` | `6` | 每個 IP 每分鐘可送出的試穿次數（回報另計，次數相同）。 |
| `PER_IP_DAILY_LIMIT` | `20` | 每個 IP 每個 UTC 日的試穿次數。 |
| `DAILY_LIMIT` | `100` | 全站每個 UTC 日的試穿次數，也就是每日花費的上限。 |
| `ALLOWED_ORIGIN` | 無 | 選填，瀏覽器 client 才需要的 CORS origin。 |
| `PORT` | `8787` | 只有 Node 版使用。 |

> 舊版的 `EXPO_PUBLIC_FASHN_API_KEY` 已移除。若你曾用它打包過任何 build，請到 FASHN 後台**輪替該金鑰**。

## 架構

```
┌──────────────────────────────────────────────────────────────────────┐
│ app/   expo-router 路由（畫面）。只組合下層，不含商業邏輯                │
│   (onboarding)/ (tabs)/ settings edit-profile manage-photos          │
│   share-id tryon-history size-charts                                 │
└───────────────┬──────────────────────────────────────────────────────┘
                │ 使用
┌───────────────▼───────────┐   ┌──────────────────┐   ┌──────────────┐
│ src/ui/   共用元件         ├──►│ src/state/       │   │ src/i18n/    │
│ 表單、照片欄位、試穿結果、   │   │ ProfileProvider  │   │ translations │
│ 同意與回報視窗、modal 外框   │   │ OnboardingDraft  │   │ format       │
└───────────────┬───────────┘   └────────┬─────────┘   └──────┬───────┘
                │                        ▼                    ▼
                │            ┌───────────────────────────────────────┐
                └───────────►│ src/services/   所有副作用             │
                             │ storage  files  images  device  locale│
                             │ tryon/ （client、session、history）    │──► server/ proxy ──► FASHN
                             └───────────────┬───────────────────────┘
                                             ▼
┌──────────────────────────────────────────────────────────────────────┐
│ src/domain/   純 TypeScript：尺寸、尺碼推薦、尺碼表、profile、試穿規則…  │
└──────────────────────────────────────────────────────────────────────┘
  src/data/（種子目錄 → domain）   src/config/env.ts   src/theme/colors.ts
```

### 目錄

| 路徑 | 職責 |
| --- | --- |
| `app/` | 路由與畫面。讀 state、呼叫 service。 |
| `src/domain/` | 純邏輯與型別：尺寸驗證與單位換算、尺碼推薦、自訂尺碼表的驗證與解析、profile 的建立／編輯／儲存格式、Fashion ID、試穿的錯誤碼／未完成工作／紀錄／回報、語言對應、網址判斷。 |
| `src/services/` | 副作用。`storage.ts`：AsyncStorage。`files.ts`：個人照片與試穿紀錄的圖檔、清除快取。`images.ts`：上傳前縮圖。`device.ts`：選圖、存相簿、分享、剪貼簿、開連結。`locale.ts`：裝置語言。`tryon/`：`tryOnClient`（proxy 的 HTTP client）、`tryOnSession`（一次試穿的完整流程與接續）、`history`（試穿紀錄）。 |
| `src/state/` | React context：`ProfileProvider`（profile 的唯一來源，所有畫面即時同步）、`OnboardingDraft`（尚未建立的資料）。 |
| `src/ui/` | 跨畫面共用的元件與 hook。 |
| `src/i18n/` | `Translations` 介面與 5 個語系表、`LanguageProvider`、`format.ts`（domain 的值 → 文案）。 |
| `src/data/` | 種子目錄 JSON 與型別化存取。 |
| `src/config/env.ts` | **唯一**讀取 `process.env` 的地方。 |
| `server/` | 零相依的試穿 proxy，Node 與 Cloudflare Worker 共用同一個 handler。 |
| `locales/` | iOS 系統權限說明的 5 語系文字。 |
| `scripts/` | 建置前檢查、Android manifest 的 config plugin、由 `assets/source/*.svg` 輸出圖示。 |
| `docs/` | 隱私權政策與服務條款草稿、上架文案、隱私揭露、[送審檢查清單](docs/store/submission-checklist.md)。 |
| `tests/` | 專案層級測試，見「測試」。 |

### 相依規則

由 `tests/project.test.ts` 自動檢查，違反會讓 `npm test` 失敗。

| 層 | 可以 import | 不可以 |
| --- | --- | --- |
| `src/domain` | 只能 import domain 內的相對路徑 | React、React Native、Expo、任何 `@/` 其他層 |
| `src/config`、`src/theme` | 無 | 其他層 |
| `src/data` | `domain` | 其他層 |
| `src/services` | `domain`、`config`、`services` | `react`（不得有 hook／元件）、`state`、`ui`、`i18n` |
| `src/i18n` | `domain`、`services` | `state`、`ui` |
| `src/state` | `domain`、`services` | `ui`、`i18n` |
| `src/ui` | `domain`、`i18n`、`theme`、`state`、`services` | 直接使用 IO SDK |
| `app/` | 以上全部 | 直接使用 IO SDK，或直接呼叫 `fetch()` |

IO SDK 指 AsyncStorage、`expo-file-system`、`expo-media-library`、`expo-sharing`、`expo-clipboard`、`expo-image-picker`、`expo-image-manipulator`、`expo-localization`、`expo-crypto`。另外，`process.env` 只能出現在 `src/config/env.ts`；client 程式碼中不得出現 `EXPO_PUBLIC_*KEY/SECRET/TOKEN` 或 `api.fashn.ai`。

### 設計原則

- **Profile 只有一份**：由 `ProfileProvider` 持有，建立與編輯是兩個不同的操作，所以編輯不會換掉 Fashion ID，其他分頁也會立即更新。
- **Domain 回傳資料，不回傳文案**：尺碼推薦回傳各部位的 `within/above/below`，驗證與試穿回傳錯誤碼，文案一律在 i18n 層產生。所以邏輯可以不依賴語言就被測試。
- **副作用由外部傳入**：`tryon/` 的三個模組都把網路、儲存、時間當參數，正式的組合只在 `tryon/index.ts`。

## 重要行為

### 試穿

- **流程**：畫面 → `tryOnSession`（縮圖並轉成 data URL）→ proxy `POST /v1/tryon` → 每 3 秒查詢 `GET /v1/tryon/:id`，最多等 3 分鐘，容忍連續 3 次暫時性錯誤。
- **上傳的圖片**：長邊縮到 1600 px 以內，轉成 JPEG（品質 0.85）。來源是 PNG、WebP 或 GIF 時保留為 PNG，去背的服裝照片才不會變成黑底；PNG 太大時仍改用 JPEG。
- **衣服來源**：可以是照片、圖片網址或**商品頁網址**；商品頁由 proxy 擷取商品圖。阻擋自動存取的商店會失敗，App 會請使用者改用照片。只有來源是商品頁時，結果才有「購買」按鈕。
- **不重複扣款**：連點只會送出一次。送出前先存下隨機的 `requestId`，proxy 對同一個 `requestId` 只付費一次，也能用它查回工作編號。所以即使在送出的瞬間斷線或 App 被關掉，重新開啟或回到前景仍會接續同一個工作（保留 24 小時）。有未完成的工作時，要先捨棄才能開始新的。
- **送出後沒有回應**：proxy 可能已經收下並計費，但 App 沒拿到工作編號，無法接續。App 會說明這次可能已經計入，不會自動重送。
- **同意**：第一次試穿前說明照片會經由 proxy 交給第三方 FASHN，同意後才送出。同意紀錄有版本號，揭露內容改變時提高版本就會重新詢問；可在設定頁撤回。
- **結果**：標示為 AI 生成，可存相簿、分享、回報。回報只送出試穿編號、原因與意見。
- **紀錄**：最近 20 筆存在 `documentDirectory/tryon-history/`。下載失敗時仍顯示結果，但會說明沒有存進紀錄。
- **錯誤**：proxy 的錯誤碼對應到 5 語系的具體說明（網路、每分鐘上限、每日上限、忙碌、圖片太大、圖片無法讀取、商品頁沒有圖片…）。對照表在 `src/domain/tryon.ts`。

### 尺碼

- 尺碼表多半只列整數（34–35、36–37），中間的空隙由相鄰兩個尺碼平分，所以每個數字都有對應的尺碼。換算成公分後，畫面上的範圍與判斷用的是同一組數字。
- 超出整張表時會說明「只是最接近的尺碼」。結果一律附上僅供參考的提醒。
- 使用者可以輸入店家的尺碼表，最多 10 張。

### 個人資料

- **尺寸驗證**：必填、必須是數字（接受 `36,5` 與全形數字）、依單位檢查合理範圍。切換單位會換算已輸入的值。編輯後未儲存就離開會先確認。
- **照片**：從選圖的快取複製到 `documentDirectory/profile-photos/`，儲存時只記檔名（iOS 更新 App 後絕對路徑會變）。側面與背面照不會上傳。
- **讀取失敗**：顯示錯誤與「再試一次」，不會當成新使用者而覆寫資料；使用者也可以確認後刪除資料重新開始。
- **刪除帳號**：先刪照片、試穿紀錄的圖檔與快取，再刪儲存的資料；中途失敗就停在設定頁，可以再試。只保留介面語言。
- **備份**：Android 停用系統備份。iOS 的資料可能包含在使用者自己的 iCloud 或電腦備份裡，App 無法刪除那些副本，設定頁有說明。
- **分享 ID**：QR code 與分享文字只包含 Fashion ID。

## 測試

`npm test` 依序執行：

| 測試 | 工具 | 內容 |
| --- | --- | --- |
| `unit` | Jest + ts-jest（Node） | `*.test.ts`：domain、services、profile 狀態、翻譯一致性、架構規則。 |
| `tests/proxy-contract.test.ts` | 同上 | App 的 client 直接接到正式的 `server/handler.mjs`，確認請求格式、每個錯誤碼與回報兩邊一致。 |
| `ui` | jest-expo + Testing Library | `tests/ui/*.test.tsx`：啟動真正的 `app/` 路由，像使用者一樣操作。只取代原生模組；網路接到正式的 proxy handler，再後面是假的 FASHN，所以不會產生費用。 |
| `server/`、`scripts/` | `node --test` | Proxy 與建置腳本。 |

只跑其中一部分：`npx jest --selectProjects ui`（或 `unit`）、`node --test server/*.test.mjs`。

寫畫面測試時使用 `tests/ui/app.ts`（啟動與操作 App）和 `tests/ui/phone.ts`（手機的狀態：檔案、儲存、權限、網路）。每次 `launchApp()` 都是冷啟動，記憶體狀態會清空、手機上的資料保留，所以同一個測試裡再呼叫一次就等於重新開啟 App。

## CI

- `.github/workflows/ci.yml`：每個 PR 與 `main` 的 push 執行。`verify` 跑 `npm ci`、typecheck、測試；`bundle` 對 iOS 與 Android 各做一次 `expo export`，因為型別與測試都過，Metro 打包仍可能失敗。
- `.github/workflows/deploy-proxy.yml`：**只能手動觸發**、只在 `main` 執行，部署 proxy 並同步 FASHN 金鑰。需要的 secrets 見 [`server/README.md`](server/README.md#部署)。

## 相依套件與理由

這裡只列出不容易從名稱看出用途，或版本有特殊考量的套件。Proxy 沒有任何 npm 相依。

| 套件 | 理由 |
| --- | --- |
| `expo-file-system` | 把照片從會被系統清除的快取搬到 document 目錄、存放試穿紀錄、刪除帳號時清除檔案。 |
| `expo-image-manipulator` | 上傳前縮圖並重新編碼成 JPEG 或 PNG。手機原圖可能超過 proxy 的 15 MB 上限，也可能是 proxy 不接受的 HEIC。 |
| `expo-crypto` | 產生無法猜測的 `requestId`；React Native 沒有內建 `crypto.randomUUID`。 |
| `expo-system-ui` | Android 要有它，`app.json` 的 `userInterfaceStyle: light` 才會生效。 |
| `expo-localization` | 第一次啟動時跟隨裝置語言，並讓 iOS 與 Android 的系統設定列出 App 支援的語言。 |
| `expo-clipboard` | 設定頁的「複製 ID」。 |
| `react-dom`（固定 `19.1.0`） | App 沒有直接使用。`expo-router` 等套件的 optional peer 會讓 npm 解析到 19.2.x，與 SDK 54 的 `react@19.1.0` 衝突，造成 `npm ci` 失敗。 |
| `jest`、`ts-jest` | 純模組的測試不需要 React Native 環境，用 ts-jest 直接在 Node 執行，速度快。 |
| `jest-expo`、`@testing-library/react-native`、`react-test-renderer` | 畫面測試。`react-test-renderer` 必須與 `react` 同版本。 |
| `@types/jest`、`@types/node` | 測試與 `process.env` 的型別。 |

## 發布

用 EAS 在雲端打包，不需要 Mac。設定在 `app.json` 與 `eas.json`；完整的送審步驟見 [`docs/store/submission-checklist.md`](docs/store/submission-checklist.md)。以下流程需要 owner 的 Expo、Apple 與 Google 帳號，**尚未實際執行過**。

### 共同準備（只做一次）

```bash
npx eas-cli login
npx eas-cli init            # 建立 EAS 專案，會把 projectId 寫回 app.json
npx eas-cli env:set production --name EXPO_PUBLIC_TRYON_PROXY_URL --value https://<你的 worker 網址> --visibility plaintext
npx eas-cli env:set production --name EXPO_PUBLIC_PRIVACY_POLICY_URL --value https://<隱私權政策網址> --visibility plaintext
npx eas-cli env:set production --name EXPO_PUBLIC_TERMS_URL --value https://<服務條款網址> --visibility plaintext
```

`eas.json` 的 `production` 會自動遞增 build number／version code，來源是 EAS（`appVersionSource: remote`）；使用者看到的版本號是 `app.json` 的 `version`。

要先在實機測試，就用 `preview` profile 打包內部安裝版。它使用 EAS 的 `preview` 環境，變數要另外設定。

### iOS（App Store）

```bash
npx eas-cli build --platform ios --profile production    # 會要求登入 Apple 開發者帳號並建立憑證
npx eas-cli submit --platform ios --profile production   # 上傳到 App Store Connect／TestFlight
```

- Bundle ID 是 `com.joshtsai.fashionid`，只支援 iPhone（`supportsTablet: false`），不需要 iPad 截圖。
- `ITSAppUsesNonExemptEncryption` 是 `false`：App 只使用系統提供的 HTTPS。

### Android（Google Play）

```bash
npx eas-cli build --platform android --profile production   # 產生 AAB
npx eas-cli submit --platform android --profile production  # 第二版以後才能用
```

- Package 是 `com.joshtsai.fashionid`，上架後不能更改。
- **第一個版本要在 Play Console 手動上傳 AAB**，之後才能用 `eas submit`（需要 Google 服務帳號金鑰）。
- 2023-11-13 之後建立的個人開發者帳號，要先完成封閉測試（至少 12 人、連續 14 天）才能申請正式發布，請算進時程。
- 需要填寫 Data safety，內容見 [`docs/store/privacy-disclosures.md`](docs/store/privacy-disclosures.md)。

### 圖示

原始檔是 `assets/source/*.svg`，修改後用 `scripts/render-icons.cjs` 重新輸出（用法寫在檔案開頭）。Google Play 的商店圖也由它輸出到 `docs/store/images/`。

## 尚未完成

### 需要 owner 處理

1. **帳號與 EAS**：Expo、Apple Developer、Google Play 帳號，以及 `eas init` 與上面的 EAS 環境變數。
2. **法務與公開網址**：`docs/legal/` 是工程草稿，要由法務審閱、補上所有【待填】，並發布到公開的 https 網址。最低使用年齡也需要決定。
3. **花費與金鑰**：在 FASHN 後台設定花費上限；輪替任何曾以 `EXPO_PUBLIC_FASHN_API_KEY` 打包過的金鑰。
4. **商店截圖**：要在實機或模擬器上擷取。Google Play 的圖示與主題圖片已在 `docs/store/images/`。
5. **實機測試**：目前只有自動化測試與打包驗證。選圖、存相簿、分享、檔案搬移、背景接續等原生行為還沒在 iOS／Android 實機上跑過，項目見送審檢查清單。
6. **翻譯校對**：5 語系的文案尚未由母語人士校對。

### 尚未實作的功能

1. **Client 驗證**：proxy 沒有身分驗證，知道網址的人都能消耗 FASHN 額度，目前只靠用量上限控制花費。需要帳號系統，或 App Attest／Play Integrity。
2. **帳號、雲端同步與品牌查詢 ID**：資料只在裝置上，換手機不會帶過去。Fashion ID 是隨機產生、沒有註冊到任何後端，所以不保證全域唯一，品牌也無法用它查詢。
3. **真實商品目錄**：內建目錄是佔位資料（未翻譯、價格固定以 `$` 顯示、聯盟連結只到首頁），所以穿搭分頁預設隱藏。
4. **Web 版**：檔案系統、相簿等是原生 API，也沒有安裝 `react-native-web`。
