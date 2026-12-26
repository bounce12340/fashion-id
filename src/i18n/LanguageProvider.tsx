import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { detectDeviceLanguage, loadInitialLanguage } from '@/services/locale';
import { saveLanguage } from '@/services/storage';
import { TRANSLATIONS } from './translations';
import type { Language, Translations } from './translations';

interface LanguageContextValue {
  language: Language;
  /** Applies immediately. Rejects when the choice could not be saved for the next start. */
  setLanguage: (language: Language) => Promise<void>;
  t: Translations;
}

const LanguageContext = createContext<LanguageContextValue>({
  language: 'en',
  setLanguage: async () => {},
  t: TRANSLATIONS.en,
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(detectDeviceLanguage);
  const chosen = useRef(false);

  useEffect(() => {
    void loadInitialLanguage().then((initial) => {
      // The user may already have picked a language on the welcome screen while this was loading.
      if (!chosen.current) setLanguageState(initial);
    });
  }, []);

  const setLanguage = useCallback(async (next: Language) => {
    chosen.current = true;
    setLanguageState(next);
    await saveLanguage(next);
  }, []);

  const value = useMemo(
    () => ({ language, setLanguage, t: TRANSLATIONS[language] }),
    [language, setLanguage],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
