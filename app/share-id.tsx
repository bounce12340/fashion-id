import { Redirect, router } from 'expo-router';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLanguage } from '@/i18n/LanguageProvider';
import { format } from '@/i18n/format';
import { shareText } from '@/services/device';
import { useProfile } from '@/state/ProfileProvider';
import { Colors } from '@/theme/colors';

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
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <View style={styles.container}>
        <Text style={styles.pageTitle}>{t.share_title}</Text>
        <Text style={styles.subtitle}>{t.share_subtitle}</Text>

        <View style={styles.card}>
          <Text style={styles.cardBrand}>FASHION ID</Text>
          <View style={styles.qrBox}>
            <QRCode value={fashionId} size={180} color={Colors.black} backgroundColor={Colors.white} />
          </View>
          <Text style={styles.cardId}>{fashionId}</Text>
        </View>

        <TouchableOpacity style={styles.shareBtn} onPress={handleShare}>
          <Text style={styles.shareBtnText}>{t.share_button}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.closeBtn} onPress={() => router.back()}>
          <Text style={styles.closeBtnText}>{t.common_close}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.ivory },
  container: { flex: 1, padding: 24, alignItems: 'center' },
  pageTitle: { fontSize: 12, letterSpacing: 4, fontWeight: '700', color: Colors.black, marginTop: 8, marginBottom: 8 },
  subtitle: { fontSize: 14, color: Colors.medGray, textAlign: 'center', lineHeight: 20, marginBottom: 28 },
  card: { width: 280, backgroundColor: Colors.black, borderRadius: 12, padding: 28, alignItems: 'center', marginBottom: 32 },
  cardBrand: { color: Colors.gold, fontSize: 11, letterSpacing: 4, fontWeight: '700', marginBottom: 20 },
  qrBox: { backgroundColor: Colors.white, padding: 12, borderRadius: 8, marginBottom: 20 },
  cardId: { color: Colors.white, fontSize: 22, fontWeight: '600', letterSpacing: 3 },
  shareBtn: { alignSelf: 'stretch', backgroundColor: Colors.gold, padding: 16, alignItems: 'center', borderRadius: 2 },
  shareBtnText: { color: Colors.white, fontSize: 14, fontWeight: '700', letterSpacing: 1 },
  closeBtn: { padding: 16, alignItems: 'center' },
  closeBtnText: { color: Colors.medGray, fontSize: 13 },
});
