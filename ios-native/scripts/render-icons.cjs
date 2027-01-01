/**
 * 把 design/mark.svg 輸出成 App 圖示與啟動畫面的圖。改圖示時才需要手動執行：
 *   node ios-native/scripts/render-icons.cjs
 * 需要環境裡已有 Playwright 與 Chromium；建置與 CI 都不會用到。
 */
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright');

const ROOT = join(__dirname, '..');
const ASSETS = join(ROOT, 'App/Resources/Assets.xcassets');
const BLACK = '#1A1A1A';
const IVORY = '#FAFAF7';

const mark = readFileSync(join(ROOT, 'design/mark.svg'), 'utf8');
/** 啟動畫面是象牙白底，識別證要反過來用黑底才看得見。 */
const markOnIvory = mark.replaceAll(IVORY, '#swap').replaceAll(BLACK, IVORY).replaceAll('#swap', BLACK);

/** scale：圖形相對畫布的比例，大於 1 時裁掉 SVG 四周的留白。background 為 null 時輸出透明背景。 */
const TARGETS = [
  // App Store 不接受帶 alpha 的圖示，所以一定要有底色。
  { file: 'AppIcon.appiconset/icon.png', svg: mark, size: 1024, scale: 1, background: BLACK },
  ...[1, 2, 3].map((factor) => ({
    file: `LaunchLogo.imageset/logo@${factor}x.png`, svg: markOnIvory, size: 160 * factor, scale: 1.2, background: null,
  })),
];

async function main() {
  const browser = await chromium.launch();
  try {
    for (const { file, svg, size, scale, background } of TARGETS) {
      const page = await browser.newPage({ viewport: { width: size, height: size } });
      const side = size * scale;
      await page.setContent(
        `<style>body{margin:0;height:100vh;overflow:hidden;background:${background ?? 'transparent'}}
        img{position:absolute;left:${(size - side) / 2}px;top:${(size - side) / 2}px;width:${side}px;height:${side}px}</style>
        <img src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}">`,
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
