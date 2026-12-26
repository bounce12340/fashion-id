import { Redirect, router } from 'expo-router';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useLanguage } from '@/i18n/LanguageProvider';
import { format } from '@/i18n/format';
import { shareText } from '@/services/device';
import { useProfile } from '@/state/ProfileProvider';
import { Colors } from '@/theme/colors';
import { ModalScreen } from '@/ui/ModalScreen';

/** Home → "Share My ID": QR code + native share sheet. Only the Fashion ID is shared, never measurements or photos. */
export default function ShareIdScreen() {
  const { t } = useLanguage();
  const { profile } = useProfile();

  if (!profile) return <Redirect href="/" />;
  const fashionId = profile.fashionId;

  async function handleShare() {
    try {
      await shareText(format(t.share_message, { id: fashionId }));
    } catch {
      Alert.alert(t.common_error);
    }
  }

  return (
    <ModalScreen title={t.share_title} onClose={() => router.back()}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.subtitle}>{t.share_subtitle}</Text>

        <View style={styles.card}>
          <Text style={styles.cardBrand}>FASHION ID</Text>
          <View style={styles.qrBox}>
            <QRCode value={fashionId} size={180} color={Colors.black} backgroundColor={Colors.white} />
          </View>
          <Text style={styles.cardId}>{fashionId}</Text>
        </View>

        <TouchableOpacity style={styles.shareBtn} onPress={handleShare} accessibilityRole="button">
          <Text style={styles.shareBtnText}>{t.share_button}</Text>
        </TouchableOpacity>
      </ScrollView>
    </ModalScreen>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24, paddingTop: 4, alignItems: 'center' },
  subtitle: { fontSize: 14, color: Colors.medGray, textAlign: 'center', lineHeight: 20, marginBottom: 28 },
  card: { width: 280, backgroundColor: Colors.black, borderRadius: 12, padding: 28, alignItems: 'center', marginBottom: 32 },
  cardBrand: { color: Colors.gold, fontSize: 11, letterSpacing: 4, fontWeight: '700', marginBottom: 20 },
  qrBox: { backgroundColor: Colors.white, padding: 12, borderRadius: 8, marginBottom: 20 },
  cardId: { color: Colors.white, fontSize: 22, fontWeight: '600', letterSpacing: 3 },
  shareBtn: { alignSelf: 'stretch', backgroundColor: Colors.gold, padding: 16, alignItems: 'center', borderRadius: 2 },
  shareBtnText: { color: Colors.white, fontSize: 14, fontWeight: '700', letterSpacing: 1 },
});
