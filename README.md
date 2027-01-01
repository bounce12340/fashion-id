# Fashion ID

iPhone App（Swift 6、SwiftUI，iOS 17 以上）。使用者建立「Fashion ID」（身體尺寸、身體比例、風格標籤、選填的正／側／背面照片）後，可以：

- **虛擬試穿**：用自己的照片，加上衣服的照片、圖片連結或商品頁，經由自家 proxy 交給 FASHN `tryon-v1.6` 產生模擬圖。
- **尺碼查詢**：把自己的尺寸和內建的美國標準尺碼表，或自己輸入的店家尺碼表比對。
- **試穿紀錄、分享 ID、設定**：資料都存在裝置上，沒有帳號伺服器。

介面有英文、繁體中文、簡體中文、日文、韓文，跟隨系統的 App 語言設定。

| 位置 | 內容 |
| --- | --- |
| [`ios-native/`](ios-native/README.md) | App：架構、執行、測試與上架 |
| [`server/`](server/README.md) | 試穿 proxy：API、用量上限與部署 |
| `docs/legal/` | 隱私權政策與服務條款草稿 |
| `docs/store/` | 上架文案、隱私標籤、[送審檢查清單](docs/store/submission-checklist.md) |

FASHN 金鑰**只存在 proxy**，App 裡沒有任何金鑰。

> 2026 年底以前的版本是 React Native（Expo），支援 iPhone 與 Android。程式已移除，需要時可以從 Git 歷史的 `675f69f` 取回。

## 重要行為

### 試穿

- **不重複扣款**：送出前先存下隨機的 `requestId`，proxy 對同一個 `requestId` 只付費一次。送出瞬間斷線或 App 被關掉，重新開啟後會接續同一個工作（保留 24 小時），不會自動重送付費請求。
- **送出後沒有回應**：App 會先向 proxy 查詢是否成立；查不到確定答案時，說明這次可能已經計入。
- **同意**：第一次試穿前說明照片會經由 proxy 交給第三方 FASHN，同意後才送出，可在設定頁撤回。揭露內容改變時，提高 `LocalStore.consentVersion` 就會重新詢問。
- **上傳的圖片**：選取時就縮到長邊 1600 px 的 JPEG，並移除拍攝地點等資訊。透明背景會補成白色。
- **結果**：標示為 AI 生成，可存相簿、分享、回報。最近 20 筆留在試穿紀錄。

### 尺碼

- 尺碼表相鄰兩個尺碼之間的空隙由兩邊平分，所以每個數字都有對應的尺碼。超出整張表時會說明「只是最接近的尺碼」。
- 店家尺碼表最多 10 張。

### 個人資料

- 側面與背面照不會上傳。分享 ID 的 QR code 與文字只包含 Fashion ID。
- 讀取失敗時顯示錯誤與重試，不會當成新使用者而覆寫資料。
- 資料可能包含在使用者自己的 iCloud 或電腦備份裡，App 無法刪除那些副本。

## CI

- `ci.yml`：每個 PR 與 `main` 的 push 執行。`server` 測 proxy；`ios-native-core` 測 App 的核心，並讓它實際連到正式的 proxy 程式；`ios-native` 在模擬器操作完整流程。FASHN 都是假的，不會產生費用。
- `deploy-proxy.yml`：**只能手動觸發**、只在 `main` 執行，部署 proxy 並同步 FASHN 金鑰。需要的 secrets 見 [`server/README.md`](server/README.md#部署)。

## 尚未完成

### 需要 owner 處理

1. **Apple Developer 帳號**：簽章、裝到實機與上架都需要。
2. **法務與公開網址**：`docs/legal/` 是工程草稿，要由法務審閱、補上所有【待填】，並發布到公開的 https 網址。最低使用年齡也需要決定。
3. **花費與金鑰**：在 FASHN 後台設定花費上限。舊版曾支援 `EXPO_PUBLIC_FASHN_API_KEY`，用它打包過的金鑰都要輪替。
4. **實機測試與商店截圖**：目前只在模擬器跑過，項目見[送審檢查清單](docs/store/submission-checklist.md)。
5. **翻譯校對**：五種語言的文案尚未由母語人士校對。

### 尚未實作的功能

1. **Client 驗證**：proxy 沒有身分驗證，知道網址的人都能消耗 FASHN 額度，目前只靠用量上限控制花費。需要帳號系統或 App Attest。
2. **帳號、雲端同步與品牌查詢 ID**：Fashion ID 是隨機產生、沒有註冊到任何後端，所以不保證全域唯一，品牌也無法用它查詢。
3. **穿搭推薦**：需要真實的商品目錄。
