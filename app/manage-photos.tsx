import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { PhotoSlot } from '@/domain/types';
import { useLanguage } from '@/i18n/LanguageProvider';
import { pickImage } from '@/services/device';
import { useProfile } from '@/state/ProfileProvider';
import { Colors } from '@/theme/colors';
import { PhotoSlots } from '@/ui/PhotoSlots';

export default function ManagePhotosScreen() {
  const { t } = useLanguage();
  const { profile, setPhoto } = useProfile();
  const [busy, setBusy] = useState(false);

  if (!profile) return <Redirect href="/" />;

  async function change(slot: PhotoSlot, sourceUri: string | null) {
    setBusy(true);
    try {
      await setPhoto(slot, sourceUri);
    } catch {
      Alert.alert(t.common_error, t.photos_saveFailed);
    } finally {
      setBusy(false);
    }
  }

  async function handlePick(slot: PhotoSlot) {
    const result = await pickImage({ aspect: [3, 4], allowsEditing: true });
    if (result.status === 'denied') Alert.alert(t.tryon_permissionNeeded, t.tryon_permissionMsg);
    if (result.status === 'picked') await change(slot, result.uri);
  }

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <View style={styles.container}>
        <Text style={styles.title}>{t.settings_managePhotos}</Text>
        <Text style={styles.subtitle}>{t.photos_manageSubtitle}</Text>

        <PhotoSlots photos={profile.photos} onPick={handlePick} onRemove={(slot) => change(slot, null)} disabled={busy} />

        <View style={styles.guideBox}>
          <Text style={styles.guideTitle}>{t.photos_guideTitle}</Text>
          <Text style={styles.guideText}>{t.photos_guide1}</Text>
          <Text style={styles.guideText}>{t.photos_guide2}</Text>
          <Text style={styles.guideText}>{t.photos_guide3}</Text>
        </View>

        <TouchableOpacity style={styles.closeBtn} onPress={() => router.back()}>
          <Text style={styles.closeBtnText}>{t.common_close}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.ivory },
  container: { flex: 1, padding: 24 },
  title: { fontSize: 26, fontWeight: '300', color: Colors.black, marginBottom: 8 },
  subtitle: { fontSize: 13, color: Colors.medGray, marginBottom: 32, lineHeight: 18 },
  guideBox: { backgroundColor: Colors.white, padding: 16, borderRadius: 4, marginBottom: 32 },
  guideTitle: { fontSize: 13, fontWeight: '700', color: Colors.black, marginBottom: 8 },
  guideText: { fontSize: 13, color: Colors.medGray, lineHeight: 20 },
  closeBtn: { backgroundColor: Colors.black, padding: 16, alignItems: 'center', borderRadius: 2 },
  closeBtnText: { color: Colors.white, fontSize: 14, fontWeight: '600', letterSpacing: 1 },
});
