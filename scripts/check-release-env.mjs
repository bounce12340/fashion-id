/**
 * EAS production 建置前的檢查（package.json 的 eas-build-pre-install hook 會呼叫）。
 *
 * EXPO_PUBLIC_* 是在打包時寫死進 App 的：漏設時建置照樣成功，但上架的版本不能試穿、
 * 或沒有隱私權政策連結，只能重新送審。所以寧可在建置一開始就失敗。
 */
import { pathToFileURL } from 'node:url';

const REQUIRED_HTTPS_VARS = {
  EXPO_PUBLIC_TRYON_PROXY_URL: '試穿 proxy 的網址，沒有它就不能試穿',
  EXPO_PUBLIC_PRIVACY_POLICY_URL: '隱私權政策的網址，沒有它設定頁不會顯示連結，商店審查會退件',
};

function isPublicHttpsUrl(value) {
  // 與 src/config/env.ts 相同的條件：new URL() 會自動補上少打的斜線，App 則會當成沒有設定。
  if (!/^https:\/\/[^\s/]+\S*$/i.test(value)) return false;
  try {
    return new URL(value).hostname.includes('.');
  } catch {
    return false;
  }
}

/** @returns {string[]} 需要修正的項目；空陣列代表可以繼續建置。 */
export function releaseEnvProblems(env) {
  if (env.EAS_BUILD_PROFILE !== 'production') return [];
  return Object.entries(REQUIRED_HTTPS_VARS).flatMap(([name, purpose]) => {
    const value = env[name]?.trim();
    if (!value) return [`${name} 尚未設定（${purpose}）`];
    // 不印出實際內容：proxy 沒有身分驗證，網址不該出現在建置紀錄裡。
    return isPublicHttpsUrl(value) ? [] : [`${name} 必須是完整的 https:// 網址（${purpose}）`];
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const problems = releaseEnvProblems(process.env);
  if (problems.length > 0) {
    console.error('production 建置已停止，請先修正 EAS 的環境變數：');
    for (const problem of problems) console.error(`  - ${problem}`);
    console.error('設定方式：npx eas-cli env:set production --name <變數名稱> --value <https 網址> --visibility plaintext');
    process.exit(1);
  }
}
