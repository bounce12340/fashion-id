import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLanguage } from '@/i18n/LanguageProvider';
import { Colors } from '@/theme/colors';

interface Props {
  visible: boolean;
  onAccept: () => void;
  onDecline: () => void;
}

/** One-time disclosure shown before the first try-on: body photos leave the device for a third-party AI. */
export function TryOnConsentModal({ visible, onAccept, onDecline }: Props) {
  const { t } = useLanguage();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDecline}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.brand}>FASHION ID</Text>
          <Text style={styles.title}>{t.tryon_consentTitle}</Text>
          <Text style={styles.body}>{t.tryon_consentBody}</Text>
          <TouchableOpacity style={styles.acceptBtn} onPress={onAccept}>
            <Text style={styles.acceptText}>{t.tryon_consentAgree}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.declineBtn} onPress={onDecline}>
            <Text style={styles.declineText}>{t.tryon_consentDecline}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(26,26,26,0.6)', justifyContent: 'center', padding: 24 },
  card: { backgroundColor: Colors.ivory, borderRadius: 8, padding: 24 },
  brand: { fontSize: 10, letterSpacing: 4, fontWeight: '700', color: Colors.gold, marginBottom: 12 },
  title: { fontSize: 22, fontWeight: '300', color: Colors.black, marginBottom: 12 },
  body: { fontSize: 14, color: Colors.medGray, lineHeight: 21, marginBottom: 24 },
  acceptBtn: { backgroundColor: Colors.black, padding: 16, borderRadius: 2, alignItems: 'center' },
  acceptText: { color: Colors.white, fontSize: 14, fontWeight: '600', letterSpacing: 1 },
  declineBtn: { padding: 16, alignItems: 'center' },
  declineText: { color: Colors.medGray, fontSize: 13 },
});
