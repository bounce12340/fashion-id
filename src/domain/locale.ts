export const APP_LANGUAGES = ['en', 'zhTW', 'zhCN', 'ko', 'ja'] as const;
export type AppLanguage = (typeof APP_LANGUAGES)[number];

/** The part of a device locale that decides the UI language. */
export interface DeviceLocale {
  /** BCP 47 tag, e.g. "zh-Hant-TW". */
  languageTag: string;
  /** Script reported separately by the OS, e.g. "Hant"; the tag itself may omit it. */
  languageScriptCode?: string | null;
}

const TRADITIONAL_CHINESE_REGIONS = ['tw', 'hk', 'mo'];

export function isAppLanguage(value: unknown): value is AppLanguage {
  return APP_LANGUAGES.some((language) => language === value);
}

/** Maps the device's preferred locale to a supported UI language; anything unsupported becomes English. */
export function languageForLocale(locale: DeviceLocale | null | undefined): AppLanguage {
  const [language, ...subtags] = (locale?.languageTag ?? '').toLowerCase().split(/[-_]/);
  // iOS reports Cantonese as "yue"; those users read Chinese, not English.
  if (language === 'zh' || language === 'yue') {
    // An explicit script wins over the region: "zh-Hans-HK" is Simplified.
    const script = subtags.find((tag) => tag === 'hant' || tag === 'hans') ?? locale?.languageScriptCode?.toLowerCase();
    if (script === 'hant') return 'zhTW';
    if (script === 'hans') return 'zhCN';
    return subtags.some((tag) => TRADITIONAL_CHINESE_REGIONS.includes(tag)) ? 'zhTW' : 'zhCN';
  }
  if (language === 'ko' || language === 'ja') return language;
  return 'en';
}
