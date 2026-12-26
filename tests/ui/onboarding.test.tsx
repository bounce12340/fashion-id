import { TRANSLATIONS } from '@/i18n/translations';
import { answerAlert, canGoBack, closeApp, createProfile, currentAlert, currentPath, field, fillMeasurements, isVisible, launchApp, see, t, tap, tapIcon, type } from './app';
import { filesIn, phone, resetPhone } from './phone';

beforeEach(resetPhone);
afterEach(closeApp);

describe('介面語言', () => {
  it.each([
    ['zh-Hant-TW', 'zhTW'],
    ['zh-Hans-CN', 'zhCN'],
    ['ko-KR', 'ko'],
    ['ja-JP', 'ja'],
    ['fr-FR', 'en'],
  ] as const)('第一次啟動時跟隨裝置：%s', async (locale, language) => {
    phone.locale = locale;
    await launchApp();
    await see(TRANSLATIONS[language].welcome_button);
  });

  it('在歡迎頁選的語言優先於裝置，重新開啟後仍保留', async () => {
    phone.locale = 'zh-Hant-TW';
    await launchApp();
    await tap('日本語');
    await see(TRANSLATIONS.ja.welcome_button);

    await launchApp();
    await see(TRANSLATIONS.ja.welcome_button);
  });
});

describe('建立 Fashion ID', () => {
  it('建立檔案與照片，完成後不能返回表單，重新開啟直接進首頁', async () => {
    await launchApp();
    await tap(t.welcome_button);
    await fillMeasurements();
    await tap(t.meas_continue);
    await tapIcon(t.photos_front);
    await tap(t.photos_create);

    expect(currentPath()).toBe('/created');
    expect(canGoBack()).toBe(false);
    const fashionId = (await see(/^FID-/)).props.children as string;
    // 照片必須離開會被系統清掉的快取。
    expect(filesIn('file:///docs/profile-photos')).toHaveLength(1);

    await tap(t.created_start);
    await see('Hello, Mia');
    expect(canGoBack()).toBe(false);

    await launchApp();
    await see('Hello, Mia');
    await see(fashionId);
    await see('1 / 3 added');
  });

  it('從照片頁返回，填過的尺寸與選過的照片都還在', async () => {
    await launchApp();
    await tap(t.welcome_button);
    await fillMeasurements();
    await tap(t.meas_continue);
    await tapIcon(t.photos_front);
    await tap(t.common_back);

    expect(currentPath()).toBe('/measurements');
    expect(field(new RegExp(`^${t.meas_bust}`)).props.value).toBe('36');
    await tap(t.meas_continue);
    // 有照片時按鈕是「建立」，沒有照片時才是「先不加照片」。
    await see(t.photos_create);
  });

  it('尺寸不合理時指出是哪一欄，不會進到下一步', async () => {
    await launchApp();
    await tap(t.welcome_button);
    await fillMeasurements({ sizes: ['9', '28', 'abc'] });
    await tap(t.meas_continue);
    expect(currentPath()).toBe('/measurements');
    await see('Enter a value between 20 and 78 in.');
    await see(t.meas_errNotNumber);

    await type(new RegExp(`^${t.meas_bust}`), '36');
    await type(new RegExp(`^${t.meas_hips}`), '38');
    await tap(t.meas_continue);
    expect(currentPath()).toBe('/photos');
  });

  it('儲存失敗時留在原頁提示，排除後可以再試', async () => {
    await launchApp();
    await tap(t.welcome_button);
    await fillMeasurements();
    await tap(t.meas_continue);
    phone.storageBroken = true;
    await tap(t.photos_skip);
    expect(currentAlert()?.title).toBe(t.created_failed);
    expect(currentPath()).toBe('/photos');

    phone.storageBroken = false;
    await tap(t.photos_skip);
    expect(currentPath()).toBe('/created');
  });
});

describe('讀不到檔案', () => {
  it('顯示錯誤而不是重新註冊；可以重試，資料不會遺失', async () => {
    await launchApp();
    await createProfile();

    phone.storageBroken = true;
    await launchApp();
    await see(t.load_errorTitle);
    expect(isVisible(t.welcome_button)).toBe(false);

    phone.storageBroken = false;
    await tap(t.common_retry);
    await see('Hello, Mia');
  });

  it('資料損毀時，確認後才會刪除並重新開始', async () => {
    phone.storage.set('fashion_id_profile', '{broken');
    await launchApp();
    await tap(t.load_startOver);
    expect(phone.storage.has('fashion_id_profile')).toBe(true);

    await answerAlert(t.common_delete);
    await see(t.welcome_button);
    expect(phone.storage.has('fashion_id_profile')).toBe(false);
  });
});
