import { useNavigation } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import { useLanguage } from '@/i18n/LanguageProvider';
import type { Translations } from '@/i18n/translations';

export function confirmDiscard(t: Translations, onDiscard: () => void): void {
  Alert.alert(t.common_discardTitle, t.common_discardMsg, [
    { text: t.common_keepEditing, style: 'cancel' },
    { text: t.common_discard, style: 'destructive', onPress: onDiscard },
  ]);
}

/**
 * Asks before the current route is closed while `dirty` is true (close button, Android back).
 * Returns a function to call right before leaving on purpose, e.g. after saving.
 */
export function useUnsavedGuard(dirty: boolean): () => void {
  const { t } = useLanguage();
  const navigation = useNavigation();
  const allowed = useRef(false);

  useEffect(() => {
    // The native swipe-down cannot be intercepted, only switched off.
    navigation.setOptions({ gestureEnabled: !dirty });
    if (!dirty) return;
    return navigation.addListener('beforeRemove', (event) => {
      if (allowed.current) return;
      event.preventDefault();
      confirmDiscard(t, () => {
        allowed.current = true;
        navigation.dispatch(event.data.action);
      });
    });
  }, [navigation, dirty, t]);

  return useCallback(() => {
    allowed.current = true;
  }, []);
}
