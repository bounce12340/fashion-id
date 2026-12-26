import { languageForLocale } from '../locale';

describe('languageForLocale', () => {
  it.each([
    ['zh-Hant-TW', null, 'zhTW'],
    ['zh-Hant', null, 'zhTW'],
    ['zh-TW', null, 'zhTW'],
    ['zh_HK', null, 'zhTW'],
    ['zh-MO', null, 'zhTW'],
    ['zh', 'Hant', 'zhTW'],
    ['yue-Hant-HK', null, 'zhTW'],
    ['zh-Hans-HK', null, 'zhCN'],
    ['zh-TW', 'Hans', 'zhCN'],
    ['zh-CN', null, 'zhCN'],
    ['zh-SG', null, 'zhCN'],
    ['zh', null, 'zhCN'],
    ['ko-KR', null, 'ko'],
    ['ja', null, 'ja'],
    ['en-US', null, 'en'],
    ['fr-FR', null, 'en'],
    ['', null, 'en'],
  ])('%s (%s) -> %s', (languageTag, languageScriptCode, expected) => {
    expect(languageForLocale({ languageTag, languageScriptCode })).toBe(expected);
  });

  it('falls back to English without a locale', () => {
    expect(languageForLocale(undefined)).toBe('en');
  });
});
