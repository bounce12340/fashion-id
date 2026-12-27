import type { Translations } from '@/i18n/translations';
import { resultUrl } from '../fakeFashn';
import { answerAlert, closeApp, createProfile, currentAlert, doubleTap, field, finishImage, goTo, isVisible, launchApp, returnToForeground, see, t, tap, tapIcon, type, wait } from './app';
import { filesIn, phone, resetPhone } from './phone';

const SHOP_PAGE = 'https://shop.example/p/1';
const PENDING = '@fashion_id_tryon_pending';

beforeEach(() => {
  resetPhone();
  phone.fashn.pages.set(SHOP_PAGE, '<meta property="og:image" content="https://shop.example/shirt.jpg">');
});
afterEach(() => {
  closeApp();
  jest.restoreAllMocks();
});

/** 停在試穿頁，商品連結已填好。 */
async function openTryOn({ consent = true, garment = SHOP_PAGE } = {}): Promise<void> {
  if (consent) phone.storage.set('@fashion_id_tryon_consent', JSON.stringify({ version: 1, acceptedAt: '2026-01-01T00:00:00Z' }));
  await launchApp();
  await createProfile();
  await tap(t.tab_tryOn);
  await type(t.tryon_urlPlaceholder, garment);
}

/** Proxy 每次失敗都會寫一行紀錄，這裡不需要看。 */
function expectProxyFailure(): void {
  jest.spyOn(console, 'error').mockImplementation(() => {});
}

describe('第一次試穿', () => {
  it('同意前不會送出任何照片；同意後得到結果，並存進紀錄', async () => {
    await openTryOn({ consent: false });
    await tap(t.tryon_generate);
    await see(t.tryon_consentTitle);
    expect(phone.fashn.runs).toHaveLength(0);

    await tap(t.tryon_consentDecline);
    expect(isVisible(t.tryon_consentTitle)).toBe(false);
    await wait(5000);
    expect(phone.fashn.runs).toHaveLength(0);

    await tap(t.tryon_catDresses);
    await tap(t.tryon_generate);
    await tap(t.tryon_consentAgree);
    await see(t.tryon_generating);
    await see(t.tryon_result, 5000);

    expect(phone.fashn.runs).toHaveLength(1);
    expect(phone.fashn.runs[0].inputs).toMatchObject({
      model_image: `data:image/jpeg;base64,${phone.uploadBase64}`,
      garment_image: 'https://shop.example/shirt.jpg',
      category: 'one-pieces', // FASHN 對連身裙的稱呼
    });
    expect(filesIn('file:///docs/tryon-history')).toHaveLength(1);
    expect(phone.storage.has(PENDING)).toBe(false);

    // 同意會記住：第二次直接開始。
    await tap(t.tryon_tryAnother);
    await type(t.tryon_urlPlaceholder, SHOP_PAGE);
    await tap(t.tryon_generate);
    expect(isVisible(t.tryon_consentTitle)).toBe(false);
    await see(t.tryon_result, 5000);
  });

  it('有隱私權政策網址時，同意前可以先打開來看', async () => {
    await launchApp({ privacyPolicyUrl: 'https://example.com/privacy' });
    await createProfile();
    await tap(t.tab_tryOn);
    await type(t.tryon_urlPlaceholder, SHOP_PAGE);
    await tap(t.tryon_generate);
    await tap(t.settings_privacy);
    expect(phone.openedUrls).toEqual(['https://example.com/privacy']);
    expect(phone.fashn.runs).toHaveLength(0);
  });
});

describe('不重複扣款', () => {
  it('連點「產生」只送出一次', async () => {
    await openTryOn();
    await doubleTap(t.tryon_generate);
    await see(t.tryon_result, 5000);
    expect(phone.fashn.runs).toHaveLength(1);
  });

  it('連點「同意」只送出一次', async () => {
    await openTryOn({ consent: false });
    await tap(t.tryon_generate);
    await doubleTap(t.tryon_consentAgree);
    await see(t.tryon_result, 5000);
    expect(phone.fashn.runs).toHaveLength(1);
  });

  it('生成中關掉 App，重新開啟後接續同一次，不重新送出', async () => {
    phone.fashn.outcome = 'processing';
    await openTryOn();
    await tap(t.tryon_generate);
    await see(t.tryon_generating);
    await wait(1000);
    expect(phone.storage.has(PENDING)).toBe(true);

    phone.fashn.finish('job-1');
    await launchApp();
    await tap(t.tab_tryOn);
    await see(t.tryon_result, 5000);
    expect(phone.fashn.runs).toHaveLength(1);
  });

  it('等待中斷線時保留這次試穿；回到前景自動接續', async () => {
    phone.fashn.outcome = 'processing';
    await openTryOn();
    await tap(t.tryon_generate);
    await wait(1000);
    phone.online = false;
    await see(t.tryon_errNetwork, 60000);
    await see(t.tryon_pendingTitle);

    phone.online = true;
    phone.fashn.finish('job-1');
    await returnToForeground();
    await see(t.tryon_result, 5000);
    expect(phone.fashn.runs).toHaveLength(1);
  });

  it('送出後還沒收到回應就斷線：恢復連線後接回同一次，只付費一次', async () => {
    await openTryOn();
    phone.losesNextSubmitAnswer = true;
    await tap(t.tryon_generate);
    await see(t.tryon_errUnconfirmed, 60000);
    await see(t.tryon_pendingTitle);
    expect(isVisible(t.tryon_generate)).toBe(false);

    phone.online = true;
    await tap(t.tryon_pendingContinue);
    await see(t.tryon_result, 10000);
    expect(phone.fashn.runs).toHaveLength(1);
  });

  it('送出後還沒收到回應就關掉 App，重新開啟後也接得回來', async () => {
    await openTryOn();
    phone.losesNextSubmitAnswer = true;
    await tap(t.tryon_generate);
    await wait(1000);
    phone.online = true;
    await launchApp();
    await tap(t.tab_tryOn);
    await see(t.tryon_result, 10000);
    expect(phone.fashn.runs).toHaveLength(1);
  });

  it('根本沒送到伺服器時，恢復連線後可以直接重新開始', async () => {
    await openTryOn();
    phone.online = false;
    await tap(t.tryon_generate);
    await see(t.tryon_errUnconfirmed, 60000);
    phone.online = true;
    await tap(t.tryon_pendingContinue);
    await see(t.tryon_generate, 10000);
    expect(phone.fashn.runs).toHaveLength(0);
    expect(phone.storage.has(PENDING)).toBe(false);
  });

  it('取消後忘記這次試穿，可以重新開始', async () => {
    phone.fashn.outcome = 'processing';
    await openTryOn();
    await tap(t.tryon_generate);
    await wait(1000);
    await tap(t.common_cancel);
    await see(t.tryon_generate);
    expect(isVisible(t.tryon_failedTitle)).toBe(false);
    expect(phone.storage.has(PENDING)).toBe(false);
  });
});

describe('失敗時說明原因', () => {
  const cases: [string, () => void, keyof Translations][] = [
    ['送出時斷線', () => { phone.online = false; }, 'tryon_errUnconfirmed'],
    ['照片無法解讀', () => { phone.uploadBase64 = 'aGVsbG8gd29ybGQh'; }, 'tryon_errInvalidImage'],
    ['照片太大', () => { phone.uploadBase64 += 'A'.repeat(15 * 1024 * 1024); }, 'tryon_errImageTooLarge'],
    ['商品頁沒有圖片', () => { phone.fashn.pages.set(SHOP_PAGE, '<p>sold out</p>'); }, 'tryon_errNoProductImage'],
    ['FASHN 忙碌', () => { phone.fashn.runError = { status: 429, name: 'RateLimitExceeded' }; }, 'tryon_errBusy'],
    ['proxy 金鑰失效', () => { phone.fashn.runError = { status: 401, name: 'UnauthorizedAccess' }; }, 'tryon_errServer'],
    ['生成失敗', () => { phone.fashn.outcome = 'failed'; }, 'tryon_errFailed'],
    ['等太久', () => { phone.fashn.outcome = 'processing'; }, 'tryon_errTimeout'],
  ];

  it.each(cases)('%s', async (_name, arrange, message) => {
    expectProxyFailure();
    await openTryOn();
    arrange();
    await tap(t.tryon_generate);
    await see(t[message], 200000);
    await see(t.tryon_failedTitle);
    expect(isVisible(t.tryon_generating)).toBe(false);
  });

  it.each([
    ['每分鐘上限', 'RATE_LIMIT_PER_MINUTE', 'tryon_errRateLimited'],
    ['個人每日上限', 'PER_IP_DAILY_LIMIT', 'tryon_errDailyLimit'],
    ['全站每日上限', 'DAILY_LIMIT', 'tryon_errDailyLimit'],
  ] as const)('%s', async (_name, limit, message) => {
    expectProxyFailure();
    phone.proxyEnv[limit] = '1';
    await openTryOn();
    // 從整分鐘開始，否則兩次送出之間剛好跨過整分鐘（或 UTC 換日）時，次數會重新計算。
    jest.setSystemTime(Date.UTC(2026, 0, 1, 12));
    await tap(t.tryon_generate);
    await see(t.tryon_result, 5000);
    await tap(t.tryon_tryAnother);
    await type(t.tryon_urlPlaceholder, SHOP_PAGE);
    await tap(t.tryon_generate);
    await see(t[message]);
    expect(phone.fashn.runs).toHaveLength(1);
  });

  it('缺照片、缺衣服或網址不完整時先提示，不會送出', async () => {
    await launchApp();
    await createProfile({ withPhoto: false });
    await tap(t.tab_tryOn);
    await tap(t.tryon_generate);
    expect(currentAlert()?.title).toBe(t.tryon_noModelPhoto);

    await tapIcon(t.tryon_addModelPhoto);
    await tap(t.tryon_generate);
    expect(currentAlert()?.title).toBe(t.tryon_addClothing);

    await type(t.tryon_urlPlaceholder, 'shop.example/p/1');
    await tap(t.tryon_generate);
    expect(currentAlert()?.title).toBe(t.tryon_invalidUrl);
    expect(phone.fashn.runs).toHaveLength(0);
  });
});

describe('這個版本沒有設定 proxy', () => {
  it('說明無法試穿，按鈕停用，其他功能照常', async () => {
    await launchApp({ proxyUrl: '' });
    await createProfile();
    await tap(t.tab_tryOn);
    await see(t.tryon_unavailableTitle);
    await see(t.tryon_errNotConfigured);
    expect(field(t.tryon_urlPlaceholder).props.editable).toBe(false);
    await tap(t.tryon_generate);
    expect(currentAlert()).toBeNull();
    expect(isVisible(t.tryon_consentTitle)).toBe(false);

    await tap(t.tab_size);
    await tap(t.size_findMySize);
    await see(t.size_recommendedSize);
  });
});

describe('結果', () => {
  async function generate(garment?: string): Promise<void> {
    await openTryOn({ garment });
    await tap(t.tryon_generate);
    await see(t.tryon_result, 5000);
  }

  it('衣服來自商品頁時，「購買」打開那一頁', async () => {
    await generate();
    await tap(t.tryon_shop);
    expect(phone.openedUrls).toEqual([SHOP_PAGE]);
  });

  it('衣服來自圖片連結或自己的照片時，沒有「購買」', async () => {
    await generate('https://shop.example/shirt.jpg');
    expect(isVisible(t.tryon_shop)).toBe(false);

    await tap(t.tryon_tryAnother);
    await tapIcon(t.tryon_uploadGarment);
    await tap(t.tryon_generate);
    await see(t.tryon_result, 5000);
    expect(phone.fashn.runs[1].inputs.garment_image).toMatch(/^data:image\/jpeg;base64,/);
    expect(isVisible(t.tryon_shop)).toBe(false);
  });

  it('圖片顯示後標示為 AI 生成；載入失敗可以重試', async () => {
    await generate();
    await see(t.tryon_aiNote);
    await finishImage(t.tryon_aiNote, 'error');
    await see(t.tryon_imageFailed);
    expect(isVisible(t.tryon_aiLabel)).toBe(false);

    await tap(t.common_retry);
    await finishImage(t.tryon_aiNote, 'load');
    await see(t.tryon_aiLabel);
  });

  it('存到相簿；沒有權限時說明，並可前往設定', async () => {
    await generate();
    await tap(t.tryon_save);
    expect(currentAlert()?.title).toBe(t.tryon_saved);
    expect(phone.photoLibrary).toHaveLength(1);

    phone.photoPermission = { granted: false, canAskAgain: false };
    await tap(t.tryon_save);
    expect(currentAlert()?.title).toBe(t.tryon_permissionNeeded);
    expect(currentAlert()?.buttons.map(({ text }) => text)).toContain(t.common_openSettings);
    expect(phone.photoLibrary).toHaveLength(1);
  });

  it('回報會送到 proxy；沒選原因時不能送出', async () => {
    await generate();
    await tap(t.report_button);
    await tap(t.report_submit);
    expect(isVisible(t.report_done)).toBe(false);

    await tap(t.report_wrongBody);
    await type(t.report_comment, ' third arm ');
    await tap(t.report_submit);
    await see(t.report_done);
    const reports = [...phone.proxyReports];
    expect(reports.map(([, value]) => JSON.parse(value))).toEqual([{ id: 'job-1', reason: 'wrong_body', comment: 'third arm' }]);
  });

  it('可以在試穿紀錄打開，刪除後圖片檔也一起刪掉', async () => {
    await generate();
    await goTo('/tryon-history');
    await tapIcon(new RegExp(`^${t.tryon_aiLabel} `));
    await see(t.tryon_shop);
    await tap(t.common_delete);
    await answerAlert(t.common_delete);
    await see(t.history_empty);
    expect(filesIn('file:///docs/tryon-history')).toHaveLength(0);
  });

  it('從試穿紀錄刪除剛才的結果後，試穿頁不再顯示它', async () => {
    await generate();
    await tap(new RegExp(`^${t.history_label} `));
    await tap(t.common_close);
    await see(t.tryon_result);

    await tap(new RegExp(`^${t.history_label} `));
    await tapIcon(new RegExp(`^${t.tryon_aiLabel} `));
    await tap(t.common_delete);
    await answerAlert(t.common_delete);
    await tap(t.common_close);
    await see(t.tryon_generate);
    expect(isVisible(t.tryon_result)).toBe(false);
  });

  it('下載結果圖時取消，不必等下載結束就能重新開始', async () => {
    phone.downloadsHang = true;
    await openTryOn();
    await tap(t.tryon_generate);
    await wait(5000);
    await see(t.tryon_generating);
    await tap(t.common_cancel);
    await see(t.tryon_generate);
    expect(isVisible(t.tryon_generating)).toBe(false);
  });

  it('下載結果圖失敗時改用原網址顯示，並說明沒有存進紀錄', async () => {
    phone.downloadsFail = true;
    await generate();
    expect(field(t.tryon_aiNote).props.source).toEqual({ uri: resultUrl('job-1') });
    await see(t.tryon_notInHistory);
  });
});
