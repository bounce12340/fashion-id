import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLanguage } from '@/i18n/LanguageProvider';
import { LANGUAGE_NAMES } from '@/i18n/translations';
import type { Language } from '@/i18n/translations';
import { Colors } from '@/theme/colors';

/** Compact language switch for the welcome screen, where Settings cannot be reached yet. */
export function LanguageChips() {
  const { t, language, setLanguage } = useLanguage();
  return (
    <View style={styles.row}>
      {(Object.keys(LANGUAGE_NAMES) as Language[]).map((lang) => {
        const selected = lang === language;
        return (
          <TouchableOpacity
            key={lang}
            style={[styles.chip, selected && styles.chipSelected]}
            onPress={() => setLanguage(lang).catch(() => Alert.alert(t.settings_languageNotSaved))}
            hitSlop={{ top: 8, bottom: 8 }}
            accessibilityRole="button"
            accessibilityState={{ selected }}
          >
            <Text style={[styles.text, selected && styles.textSelected]}>{LANGUAGE_NAMES[lang]}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: Colors.lightGray },
  chipSelected: { backgroundColor: Colors.black, borderColor: Colors.black },
  text: { fontSize: 12, color: Colors.medGray, fontWeight: '600' },
  textSelected: { color: Colors.white },
});
