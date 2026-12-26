import { getLocales } from 'expo-localization';
import { isAppLanguage, languageForLocale } from '@/domain/locale';
import type { AppLanguage } from '@/domain/locale';
import { loadLanguage } from './storage';

/** UI language matching the device settings. Synchronous, so it can seed the first render. */
export function detectDeviceLanguage(): AppLanguage {
  try {
    return languageForLocale(getLocales()[0]);
  } catch {
    return 'en';
  }
}

/** The language the user picked earlier, otherwise the device's. */
export async function loadInitialLanguage(): Promise<AppLanguage> {
  const saved = await loadLanguage().catch(() => null);
  return isAppLanguage(saved) ? saved : detectDeviceLanguage();
}
