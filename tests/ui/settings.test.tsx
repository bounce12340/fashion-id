import { TRANSLATIONS } from '@/i18n/translations';
import { answerAlert, canGoBack, closeApp, createProfile, currentAlert, currentPath, field, goTo, isVisible, launchApp, see, t, tap, tapIcon, type } from './app';
import { filesIn, phone, resetPhone } from './phone';

beforeEach(resetPhone);
afterEach(closeApp);

const openSettings = () => tapIcon(t.settings_preferences);

describe('刪除帳號', () => {
  /** 有照片、試穿紀錄與同意的帳號。 */
  async function createFullAccount(): Promise<void> {
    await launchApp();
    await tap('English');
    await createProfile();
    await tap(t.tab_tryOn);
    await type(t.tryon_urlPlaceholder, 'https://shop.example/shirt.jpg');
    await tap(t.tryon_generate);
    await tap(t.tryon_consentAgree);
    await see(t.tryon_result, 5000);
    await goTo('/settings');
  }

  it('確認後清除所有個人資料與檔案，回到歡迎頁且不能返回；語言保留', async () => {
    await createFullAccount();
    await tap(t.settings_deleteAccount);
    await answerAlert(t.settings_deleteConfirm);

    await see(t.welcome_button);
    expect(canGoBack()).toBe(false);
    expect([...phone.storage]).toEqual([['@fashion_id_language', 'en']]);
    expect(filesIn('file:///docs').filter((uri) => /\.\w+$/.test(uri))).toEqual([]);
    expect(filesIn('file:///cache').filter((uri) => /\.\w+$/.test(uri))).toEqual([]);

    await launchApp();
    await see(t.welcome_button);
  });

  it('按取消時什麼都不會刪除', async () => {
    await createFullAccount();
    const before = new Map(phone.storage);
    await tap(t.settings_deleteAccount);
    await answerAlert(t.common_cancel);
    expect(phone.storage).toEqual(before);
    expect(currentPath()).toBe('/settings');
  });

  it('刪除失敗時留在設定頁並提示，不會假裝已刪除', async () => {
    await createFullAccount();
    await tap(t.settings_deleteAccount);
    phone.storageBroken = true;
    await answerAlert(t.settings_deleteConfirm);
    expect(currentAlert()?.title).toBe(t.common_error);
    expect(currentPath()).toBe('/settings');
  });
});

describe('設定', () => {
  it('切換語言後整個 App 立即改變，重新開啟仍保留', async () => {
    await launchApp();
    await createProfile();
    await openSettings();
    await tap(t.settings_language);
    await tap(/繁體中文/);
    await see(TRANSLATIONS.zhTW.settings_deleteAccount);
    await launchApp();
    await see(TRANSLATIONS.zhTW.home_quickActions);
  });

  it('只顯示這個版本有網址的條款', async () => {
    await launchApp({ privacyPolicyUrl: 'https://example.com/privacy' });
    await createProfile();
    await openSettings();
    expect(isVisible(t.settings_terms)).toBe(false);
    await tap(t.settings_privacy);
    expect(phone.openedUrls).toEqual(['https://example.com/privacy']);
  });

  it('修改尺寸後離開會先確認；儲存後首頁跟著更新', async () => {
    await launchApp();
    await createProfile();
    await openSettings();
    await tap(t.settings_editMeasurements);
    await type(new RegExp(`^${t.meas_bust}`), '40');
    await tap(t.common_close);
    expect(currentAlert()?.title).toBe(t.common_discardTitle);
    await answerAlert(t.common_keepEditing);
    expect(field(new RegExp(`^${t.meas_bust}`)).props.value).toBe('40');

    await tap(t.meas_save);
    await tap(t.common_close);
    await see('40 in');
  });
});

describe('穿搭分頁', () => {
  it('預設隱藏：沒有分頁、沒有首頁捷徑，連結也打不開', async () => {
    await launchApp();
    await createProfile();
    expect(isVisible(t.tab_outfits)).toBe(false);
    expect(isVisible(t.home_outfitIdeas)).toBe(false);
    await goTo('/outfits');
    await see('Hello, Mia');
    expect(isVisible(t.outfits_subtitle)).toBe(false);
  });

  it('開啟旗標後才顯示', async () => {
    await launchApp({ showOutfits: true });
    await createProfile();
    await see(t.home_outfitIdeas);
    await tap(t.tab_outfits);
    await see(t.outfits_subtitle);
  });
});
