# 送審檢查清單

> 商店規定以查閱日 2026-12-26 的官方頁面為準，送審前請再確認一次。

## 1. 經營者要先決定或準備

- [ ] 搜尋整個 repo 的 `【待填`，全部補上：`grep -rn "【待填" docs/`
- [ ] 法務審閱隱私權政策與服務條款，移除草稿標示，發布到公開的 https 網址
- [ ] 決定最低使用年齡。FASHN 要求客戶確保終端使用者合法使用，必要時取得家長同意（[FASHN 條款](https://fashn.ai/legal/terms-of-service)）
- [ ] 確認能公開使用「Fashion ID」這個名稱（商標與商店內重名）
- [ ] 準備支援網址與聯絡信箱
- [ ] 註冊 Apple Developer Program 與 Google Play 開發者帳號

## 2. 後端

- [ ] 用 GitHub Actions「Deploy try-on proxy」部署，`GET /health` 回傳 `"configured": true`
- [ ] 在 FASHN 後台設定花費上限，並確認額度足夠審查期間使用
- [ ] 確認用量上限：每 IP 每日 `PER_IP_DAILY_LIMIT`、全站每日 `DAILY_LIMIT`。全站額度用完時，審查人員也無法試穿
- [ ] 安排人員定期查看使用者回報（KV 內 `report:` 開頭的 key，90 天後會自動刪除）

## 3. EAS 環境變數（production）

- [ ] `EXPO_PUBLIC_TRYON_PROXY_URL`：正式 proxy 的 https 網址
- [ ] `EXPO_PUBLIC_PRIVACY_POLICY_URL`：隱私權政策的 https 網址
- [ ] `EXPO_PUBLIC_TERMS_URL`：服務條款網址；沒設定時設定頁不會顯示這一項
- [ ] 不要設定 `EXPO_PUBLIC_SHOW_OUTFITS`：穿搭目錄仍是佔位資料

production 建置會先執行 `scripts/check-release-env.mjs`，前兩項缺少或不是 https 時會直接停止。

## 4. 實機測試（iOS 與 Android）

目前只驗證過型別、單元測試、打包與原生設定，以下流程都還沒在實機上跑過：

- [ ] 第一次開啟：語言跟隨裝置，歡迎頁可以切換語言
- [ ] 選圖：不應該跳出相簿權限要求
- [ ] 存相簿：iOS 只要求「加入照片」權限；Android 13 以上不要求權限；**Android 12 以下會要求儲存空間權限，請至少測一台**
- [ ] 試穿：同意畫面、成功、取消、斷網、把 App 切到背景再回來
- [ ] 貼商品頁連結：成功抓到圖片，以及抓不到時的提示
- [ ] 回報功能可以送出（Google Play 的 AI 生成內容政策要求，不能用就不能送審）
- [ ] 試穿結果有「AI 生成」標示
- [ ] 用 Android 選一張去背的透明 PNG 當服裝照片，確認試穿結果沒有把背景當成黑色
- [ ] 刪除帳號後重新開啟，沒有殘留資料
- [ ] 五種語言的系統權限說明都正確（iOS）
- [ ] 上架文案提到的功能都能使用，包括自訂尺碼表與試穿紀錄
- [ ] 圖示與啟動畫面：iOS、Android 圓形圖示、Android 12 以上的啟動畫面

## 5. App Store

- [ ] App 只支援 iPhone（`supportsTablet: false`），不需要 iPad 截圖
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

The camera is not used. NSCameraUsageDescription is present only because the photo picker library references camera APIs.

Contact for review: 【待填：name, phone, email】
```

## 6. Google Play

- [ ] 2023-11-13 之後建立的個人開發者帳號，要先完成[封閉測試](https://support.google.com/googleplay/android-developer/answer/14151465)：至少 12 位測試人員連續參加 14 天，才能申請正式發布。**請把這段時間算進時程**
- [ ] [目標 API 級別](https://support.google.com/googleplay/android-developer/answer/11926878)：新 App 必須以 Android 16（API 36）以上為目標。目前使用的 React Native 0.81 預設就是 36
- [ ] 第一個版本要在 Play Console 手動上傳 AAB，之後才能用 `eas submit`
- [ ] Data safety：[privacy-disclosures.md](privacy-disclosures.md)
- [ ] [AI 生成內容政策](https://support.google.com/googleplay/android-developer/answer/14094294)：App 內要能回報不當結果
- [ ] 內容分級、目標對象年齡、廣告聲明（無廣告）
- [ ] 上傳商店圖示 [`google-play-icon.png`](images/google-play-icon.png)（512×512）與主題圖片 [`google-play-feature.png`](images/google-play-feature.png)（1024×500）

### Android 權限

正式版會宣告：`INTERNET`、`VIBRATE`（Expo 範本預設），以及只到 Android 12L 的 `WRITE_EXTERNAL_STORAGE`。後者是舊系統存相簿必要的權限。相機、麥克風、讀取相簿與懸浮視窗權限都已封鎖，所以不需要填「相片和影片權限」聲明。
