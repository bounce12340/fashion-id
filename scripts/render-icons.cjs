/**
 * 把 assets/source/ 的 SVG 輸出成 app.json 使用的 PNG。改圖示時才需要手動執行：
 *   node scripts/render-icons.cjs
 * 需要環境裡已有 Playwright 與 Chromium；它不是專案相依，建置與 CI 都不會用到。
 */
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright');

const ASSETS = join(__dirname, '..', 'assets');
const BLACK = '#1A1A1A';
const IVORY = '#FAFAF7';

const mark = readFileSync(join(ASSETS, 'source/mark.svg'), 'utf8');
const favicon = readFileSync(join(ASSETS, 'source/favicon.svg'), 'utf8');
/** 啟動畫面是象牙白底，識別證要反過來用黑底才看得見。 */
const markOnIvory = mark.replaceAll(IVORY, '#swap').replaceAll(BLACK, IVORY).replaceAll('#swap', BLACK);

/** scale：圖形相對畫布的比例。background 為 null 時輸出透明背景。 */
const TARGETS = [
  // App Store 不接受帶 alpha 的圖示，所以一定要有底色。
  { file: 'icon.png', svg: mark, size: 1024, scale: 1, background: BLACK },
  // Android 會裁成各種形狀，主體必須落在中央直徑 66% 的圓內。
  { file: 'adaptive-icon.png', svg: mark, size: 1024, scale: 0.66, background: null },
  // Android 12+ 的啟動畫面也會裁成圓形，留白同理。
  { file: 'splash-icon.png', svg: markOnIvory, size: 1024, scale: 0.6, background: null },
  { file: 'favicon.png', svg: favicon, size: 48, scale: 1, background: null },
];

async function main() {
  const browser = await chromium.launch();
  try {
    for (const { file, svg, size, scale, background } of TARGETS) {
      const page = await browser.newPage({ viewport: { width: size, height: size } });
      const source = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      await page.setContent(
        `<style>body{margin:0;height:100vh;display:grid;place-items:center;background:${background ?? 'transparent'}}</style>` +
          `<img src="${source}" style="width:${size * scale}px;height:${size * scale}px">`,
      );
      // 不透明的截圖是 RGB PNG，沒有 alpha channel；omitBackground 才會輸出 RGBA。
      await page.screenshot({ path: join(ASSETS, file), omitBackground: background === null });
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

main();
