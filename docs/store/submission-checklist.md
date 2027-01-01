# 送審檢查清單

> App Store 規定以查閱日 2026-12-26 的官方頁面為準，送審前請再確認一次。

## 1. 經營者要先決定或準備

- [ ] 搜尋整個 repo 的 `【待填`，全部補上：`grep -rn "【待填" docs/`
- [ ] 法務審閱隱私權政策與服務條款，移除草稿標示，發布到公開的 https 網址
- [ ] 決定最低使用年齡。FASHN 要求客戶確保終端使用者合法使用，必要時取得家長同意（[FASHN 條款](https://fashn.ai/legal/terms-of-service)）
- [ ] 確認能公開使用「Fashion ID」這個名稱（商標與商店內重名）
- [ ] 準備支援網址與聯絡信箱
- [ ] 註冊 Apple Developer Program

## 2. 後端

- [ ] 用 GitHub Actions「Deploy try-on proxy」部署，`GET /health` 回傳 `"configured": true`
- [ ] 在 FASHN 後台設定花費上限，並確認額度足夠審查期間使用
- [ ] 確認用量上限：每 IP 每日 `PER_IP_DAILY_LIMIT`、全站每日 `DAILY_LIMIT`。全站額度用完時，審查人員也無法試穿
- [ ] 安排人員定期查看使用者回報（KV 內 `report:` 開頭的 key，90 天後會自動刪除）

## 3. 建置設定

- [ ] 在 `ios-native/Config/Local.xcconfig` 填入以下的值，網址不要寫 `https://`：
  - `TRYON_PROXY`：正式 proxy 的位址
  - `PRIVACY_POLICY`：隱私權政策網址。這兩項留空時 Archive 會直接失敗
  - `TERMS`：服務條款網址，留空時設定頁不顯示
  - `DEVELOPMENT_TEAM`：Apple 開發者帳號的 Team ID
- [ ] 提高 `ios-native/Config/App.xcconfig` 的 `CURRENT_PROJECT_VERSION`（同一版本每次上傳都要不同）
- [ ] 在 Xcode 執行 Product → Archive，再上傳到 App Store Connect

## 4. 實機測試

CI 在模擬器操作過完整流程，但試穿用的是假的 FASHN。以下要在實機上確認：

- [ ] 第一次開啟：語言跟隨裝置，歡迎頁可以切換語言
- [ ] 選圖：不應該跳出相簿權限要求
- [ ] 存相簿：只要求「加入照片」權限，五種語言的說明都正確；拒絕後有提示
- [ ] 試穿：同意畫面、真正的 FASHN 結果、取消、斷網、把 App 切到背景再回來
- [ ] 貼商品頁連結：成功抓到圖片，以及抓不到時的提示
- [ ] 選一張去背的透明 PNG 當服裝照片，確認試穿結果沒有把背景當成黑色
- [ ] 試穿結果有「AI 生成」標示，回報可以送出
- [ ] 按壓、震動與動態的手感；開啟「減少動態效果」與最大字級再看一次
- [ ] 刪除帳號後重新開啟，沒有殘留資料
- [ ] 上架文案提到的功能都能使用，包括自訂尺碼表與試穿紀錄
- [ ] 圖示與啟動畫面

## 5. App Store

- [ ] App 只支援 iPhone（`TARGETED_DEVICE_FAMILY: "1"`），不需要 iPad 截圖
- [ ] 截圖尺寸依[官方規格](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/)準備
- [ ] 上架文案：[listing.zhTW.md](listing.zhTW.md)、[listing.en.md](listing.en.md)
- [ ] 隱私標籤：[privacy-disclosures.md](privacy-disclosures.md)
- [ ] 年齡分級問卷：如實回答 AI 生成內容與使用者上傳照片的相關問題
- [ ] [審查指南 5.1.2(i)](https://developer.apple.com/app-store/review/guidelines/)：把個人資料交給第三方 AI 前要清楚揭露並取得同意。確認同意畫面寫出 FASHN 的名稱與傳送的內容
- [ ] 出口合規：`ITSAppUsesNonExemptEncryption` 已設為 `false`
- [ ] 填寫下方的審查備註

### 審查備註（英文，可直接貼上）

```text
No account or login is needed. The app has no user accounts; "Delete Account" in Settings deletes the profile, photos and history stored on the device.

To test AI try-on:
1. Tap through onboarding and enter any measurements.
2. Add a full-body front photo (photos are optional during onboarding and can be added later).
3. Open the Try On tab, upload a clothing photo or paste an https product link, choose a category and generate.
4. A consent screen explains that the front photo and clothing image are sent to our server and processed by FASHN, a third-party AI service. Nothing is sent before the user agrees.

Results are labelled as AI-generated and can be reported in the app. Try-on has a daily limit per network.

The camera is not used. Photos are chosen with the system photo picker, so the app only asks for permission to add pictures when the user saves a result.

Contact for review: 【待填：name, phone, email】
```
