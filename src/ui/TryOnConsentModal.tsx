import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLanguage } from '@/i18n/LanguageProvider';
import { Colors } from '@/theme/colors';

interface Props {
  visible: boolean;
  onAccept: () => void;
  onDecline: () => void;
  /** Opens the privacy policy. Left out when this build has no policy URL. */
  onOpenPrivacy?: () => void;
}

/** One-time disclosure shown before the first try-on: body photos leave the device for a third-party AI. */
export function TryOnConsentModal({ visible, onAccept, onDecline, onOpenPrivacy }: Props) {
  const { t } = useLanguage();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDecline}>
      <View style={styles.backdrop}>
        <ScrollView style={styles.card} contentContainerStyle={styles.content}>
          <Text style={styles.brand}>FASHION ID</Text>
          <Text style={styles.title}>{t.tryon_consentTitle}</Text>
          <Text style={styles.body}>{t.tryon_consentBody}</Text>
          {onOpenPrivacy ? (
            <TouchableOpacity style={styles.privacyBtn} onPress={onOpenPrivacy} hitSlop={8} accessibilityRole="link">
              <Text style={styles.privacyText}>{t.settings_privacy}</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={styles.acceptBtn} onPress={onAccept} accessibilityRole="button">
            <Text style={styles.acceptText}>{t.tryon_consentAgree}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.declineBtn} onPress={onDecline} accessibilityRole="button">
            <Text style={styles.declineText}>{t.tryon_consentDecline}</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(26,26,26,0.6)', justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 48 },
  card: { flexGrow: 0, backgroundColor: Colors.ivory, borderRadius: 8 },
  content: { padding: 24 },
  brand: { fontSize: 10, letterSpacing: 4, fontWeight: '700', color: Colors.goldText, marginBottom: 12 },
  title: { fontSize: 22, fontWeight: '300', color: Colors.black, marginBottom: 12 },
  body: { fontSize: 14, color: Colors.medGray, lineHeight: 21, marginBottom: 24 },
  privacyBtn: { alignSelf: 'flex-start', marginTop: -8, marginBottom: 24 },
  privacyText: { fontSize: 13, color: Colors.black, textDecorationLine: 'underline' },
  acceptBtn: { backgroundColor: Colors.black, padding: 16, borderRadius: 2, alignItems: 'center' },
  acceptText: { color: Colors.white, fontSize: 14, fontWeight: '600', letterSpacing: 1 },
  declineBtn: { padding: 16, alignItems: 'center' },
  declineText: { color: Colors.medGray, fontSize: 13 },
});
