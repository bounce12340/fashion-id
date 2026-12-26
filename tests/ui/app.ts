/** 啟動整個 App（真正的 app/ 路由），並提供「像使用者一樣」操作畫面的函式。 */
import * as path from 'path';
import { TRANSLATIONS } from '@/i18n/translations';
import type { Translations } from '@/i18n/translations';
import { PROXY_URL, createNetwork, phone } from './phone';

type Testing = typeof import('expo-router/testing-library');
type ReactNative = typeof import('react-native');
type Element = ReturnType<Testing['screen']['getByText']>;
type Matcher = string | RegExp;

/** 大部分測試使用英文介面。 */
export const t: Translations = TRANSLATIONS.en;

// 測試函式會在每次啟動時重新載入，不能讓它在測試中途註冊 afterEach。
process.env.RNTL_SKIP_AUTO_CLEANUP = 'true';
const APP_DIR = path.resolve(__dirname, '../../app');
const realSetTimeout = setTimeout;

// 導覽列套件自己觸發的過時警告，每次切換分頁都會出現一次。
const warn = console.warn;
console.warn = (...args: unknown[]) => {
  if (!String(args[0]).startsWith("Passing an object as the argument to 'navigate'")) warn(...args);
};

export interface LaunchOptions {
  /** 這個 build 的 EXPO_PUBLIC_* 設定。 */
  proxyUrl?: string;
  privacyPolicyUrl?: string;
  termsUrl?: string;
  showOutfits?: boolean;
  /** 開啟 App 的連結。 */
  url?: string;
}

let testing: Testing | null = null;
let rn: ReactNative;
let view: ReturnType<Testing['renderRouter']>;
let alert: { title: string; message?: string; buttons: { text?: string; onPress?: () => void }[] } | null = null;

function ui(): Testing {
  if (!testing) throw new Error('請先呼叫 launchApp()');
  return testing;
}

/**
 * 冷啟動。所有模組都重新載入，所以記憶體裡的狀態會消失，只剩手機上的資料：
 * 在同一個測試裡呼叫第二次，就等於使用者關掉 App 再打開。
 */
export async function launchApp(options: LaunchOptions = {}): Promise<void> {
  closeApp();
  jest.resetModules();
  process.env.EXPO_PUBLIC_TRYON_PROXY_URL = options.proxyUrl ?? PROXY_URL;
  process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL = options.privacyPolicyUrl ?? '';
  process.env.EXPO_PUBLIC_TERMS_URL = options.termsUrl ?? '';
  process.env.EXPO_PUBLIC_SHOW_OUTFITS = options.showOutfits ? '1' : '';

  testing = require('expo-router/testing-library') as Testing;
  rn = require('react-native') as ReactNative;
  alert = null;
  jest.spyOn(rn.Alert, 'alert').mockImplementation((title, message, buttons = []) => {
    alert = { title, message, buttons };
  });
  jest.spyOn(rn.Linking, 'openURL').mockImplementation(async (url) => void phone.openedUrls.push(url));
  globalThis.fetch = createNetwork();
  view = testing.renderRouter(APP_DIR, { initialUrl: options.url ?? '/' });
  await wait(300);
}

export function closeApp(): void {
  testing?.cleanup();
  testing = null;
}

/** 讓時間經過 `ms`（假時鐘），並等 proxy 與儲存的非同步工作跑完。 */
export async function wait(ms: number): Promise<void> {
  const step = Math.max(50, ms / 20);
  for (let passed = 0; passed < ms; passed += step) {
    await ui().act(async () => {
      await jest.advanceTimersByTimeAsync(step);
      // Request / Response 的內容由 Node 在真正的 event loop 讀取，假時鐘推不動它。
      await new Promise<void>((resolve) => realSetTimeout(resolve, 0));
    });
  }
}

/** 畫面上看得到這段文字就回傳該元件；最多等 `ms`。 */
export async function see(text: Matcher, ms = 1000): Promise<Element> {
  for (let passed = 0; passed < ms && !isVisible(text); passed += 100) await wait(100);
  return ui().screen.getByText(text);
}

export function isVisible(text: Matcher): boolean {
  return ui().screen.queryAllByText(text).length > 0;
}

export function field(label: Matcher): Element {
  return ui().screen.getByLabelText(label);
}

/** 點有這段文字的按鈕。停用的按鈕點了不會有反應，和真機一樣。 */
export async function tap(text: Matcher): Promise<void> {
  ui().fireEvent.press(await see(text));
  await wait(300);
}

/** 點只有圖示或圖片的按鈕（以無障礙標籤尋找）。 */
export async function tapIcon(label: Matcher): Promise<void> {
  ui().fireEvent.press(field(label));
  await wait(300);
}

/** 兩次點擊之間 React 還沒重新繪製，也就是使用者連點。 */
export async function doubleTap(text: Matcher): Promise<void> {
  const button = await see(text);
  await ui().act(async () => {
    ui().fireEvent.press(button);
    ui().fireEvent.press(button);
  });
  await wait(300);
}

export async function type(label: Matcher, value: string): Promise<void> {
  ui().fireEvent.changeText(field(label), value);
  await wait(50);
}

/** 目前的系統提示視窗；沒有則為 null。 */
export function currentAlert() {
  return alert;
}

/** 按下提示視窗的按鈕。 */
export async function answerAlert(buttonText: string): Promise<void> {
  const button = alert?.buttons.find(({ text }) => text === buttonText);
  if (!button) throw new Error(`提示視窗沒有「${buttonText}」按鈕：${JSON.stringify(alert)}`);
  alert = null;
  await ui().act(async () => button.onPress?.());
  await wait(600);
}

export function currentPath(): string {
  return view.getPathname();
}

export function canGoBack(): boolean {
  return ui().testRouter.canGoBack();
}

export async function goTo(url: string): Promise<void> {
  const { router } = require('expo-router') as typeof import('expo-router');
  await ui().act(async () => router.push(url as never));
  await wait(300);
}

/** 圖片元件的載入結果由系統決定，測試要自己觸發。 */
export async function finishImage(label: Matcher, outcome: 'load' | 'error'): Promise<void> {
  const nativeEvent = outcome === 'load' ? { source: { width: 900, height: 1200 } } : { error: 'not found' };
  ui().fireEvent(field(label), outcome, { nativeEvent });
  await wait(50);
}

/** 系統把 App 切到前景。 */
export async function returnToForeground(): Promise<void> {
  const addListener = rn.AppState.addEventListener as jest.Mock;
  await ui().act(async () => {
    for (const [event, listener] of addListener.mock.calls) if (event === 'change') listener('active');
  });
  await wait(600);
}

/** 走完 onboarding，停在首頁。 */
export async function createProfile({ withPhoto = true, unit = 'in' as 'in' | 'cm', sizes = ['36', '28', '38'] } = {}) {
  await tap(t.welcome_button);
  await fillMeasurements({ unit, sizes });
  await tap(t.meas_continue);
  if (withPhoto) await tapIcon(t.photos_front);
  await tap(withPhoto ? t.photos_create : t.photos_skip);
  await tap(t.created_start);
}

export async function fillMeasurements({ unit = 'in' as 'in' | 'cm', sizes = ['36', '28', '38'] } = {}): Promise<void> {
  await tap(unit);
  await type(t.meas_firstName, 'Mia');
  await type(new RegExp(`^${t.meas_bust}`), sizes[0]);
  await type(new RegExp(`^${t.meas_waist}`), sizes[1]);
  await type(new RegExp(`^${t.meas_hips}`), sizes[2]);
  await tap(t.style_Minimalist);
}
