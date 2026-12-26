import type { ReactNode } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Edge } from 'react-native-safe-area-context';
import { useLanguage } from '@/i18n/LanguageProvider';
import { Colors } from '@/theme/colors';

/** iOS shows modal routes as a card below the status bar; Android draws them edge to edge, behind it. */
export const MODAL_EDGES: readonly Edge[] = Platform.OS === 'android' ? ['top', 'bottom'] : ['bottom'];

interface HeaderProps {
  title: string;
  onClose: () => void;
  /** Shown instead of nothing on the left, for a second level inside the same modal. */
  onBack?: () => void;
}

export function ModalHeader({ title, onClose, onBack }: HeaderProps) {
  const { t } = useLanguage();
  return (
    <View style={styles.header}>
      <View style={styles.side}>
        {onBack ? (
          <TouchableOpacity onPress={onBack} hitSlop={12} accessibilityRole="button">
            <Text style={styles.action}>‹ {t.common_back}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <Text style={styles.title} accessibilityRole="header">{title}</Text>
      <View style={[styles.side, styles.right]}>
        <TouchableOpacity onPress={onClose} hitSlop={12} accessibilityRole="button">
          <Text style={styles.action}>{t.common_close}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

/** Frame of every modal route: safe area, title and a close button (Android has no swipe-down). */
export function ModalScreen({ children, ...header }: HeaderProps & { children: ReactNode }) {
  return (
    <SafeAreaView style={styles.safe} edges={MODAL_EDGES}>
      <ModalHeader {...header} />
      {children}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.ivory },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingVertical: 16 },
  side: { minWidth: 56 },
  right: { alignItems: 'flex-end' },
  title: { flex: 1, textAlign: 'center', fontSize: 12, letterSpacing: 3, fontWeight: '700', textTransform: 'uppercase', color: Colors.black },
  action: { fontSize: 14, color: Colors.medGray },
});
