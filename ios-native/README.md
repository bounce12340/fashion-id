# Fashion ID：iPhone App

以 Swift 6 與 SwiftUI 寫成，最低支援 iOS 17。試穿沿用 [`server/`](../server/) 的 proxy，App 裡沒有任何金鑰。

## 結構

| 位置 | 內容 |
| --- | --- |
| `Core/` | Swift package：尺碼規則、表單檢查、本機儲存、試穿流程、畫面狀態、五種語言的文案。不依賴 UIKit，macOS 與 Linux 都能測 |
| `App/` | SwiftUI 畫面與系統功能（選照片、存相簿、分享） |
| `UITests/` | 在模擬器操作完整流程，並留下截圖 |
| `Config/` | 建置設定與 `Info.plist` |
| `design/` | 圖示原始檔；修改後用 `scripts/render-icons.cjs` 輸出 |
| `project.yml` | Xcode 專案的定義；`FashionID.xcodeproj` 由它產生，不進版本控制 |

## 在 Mac 上執行

需要 Xcode 26 以上。

```sh
brew install xcodegen
cd ios-native
cp Config/Local.xcconfig.example Config/Local.xcconfig   # 填 proxy 位址；實機與上架另填 Team ID
xcodegen generate
open FashionID.xcodeproj
```

- 不填 `TRYON_PROXY` 也能執行，只是試穿停用。Archive 時沒有填 `TRYON_PROXY` 或 `PRIVACY_POLICY` 會直接失敗。
- `Local.xcconfig` 裡的值會打包進 App，等於公開，不能放金鑰。

## 測試

```sh
swift test --package-path Core
```

其中 `ProxyContractTests` 會啟動正式的 `server/node.mjs`，確認欄位、錯誤碼與回報兩邊一致，所以需要 Node 20 以上。

UI 測試要先啟動 proxy。後面接的是假的 FASHN，不會產生費用：

```sh
FASHN_API_KEY=test RATE_LIMIT_PER_MINUTE=100 node --import ./scripts/fake-fashn.mjs ../server/node.mjs
```

再於 Xcode 執行 `FashionID` scheme 的測試。CI 的 `ios-native-core` 與 `ios-native` 工作會做同樣的事（每項模擬器測試各跑一個工作；新增測試時要一併加進 `ci.yml` 的清單），截圖放在該次執行的 artifact。

## 上架

尚未實際執行過。完整步驟見[送審檢查清單](../docs/store/submission-checklist.md)。

1. 在 `Config/Local.xcconfig` 填入 `TRYON_PROXY`、`PRIVACY_POLICY`、`TERMS` 與 `DEVELOPMENT_TEAM`。
2. 每次上傳前提高 `Config/App.xcconfig` 的 `CURRENT_PROJECT_VERSION`；使用者看到的版本號是 `MARKETING_VERSION`。
3. `xcodegen generate` 後在 Xcode 選 **Product → Archive**，再用 Organizer 上傳到 App Store Connect。

Bundle ID 是 `com.joshtsai.fashionid`，上架後不能更改。

## 資料放在哪裡

個人資料、照片、試穿歷史與尺碼表都在 App 的 Application Support 資料夾，不會上傳。只有按下「生成試穿效果」並同意後，才會把正面照與服裝圖片（或連結）送到 proxy。「刪除帳號」會清除全部。

語言直接使用系統的「App 語言」設定，所以在 App 內或系統設定裡更改，結果相同。
