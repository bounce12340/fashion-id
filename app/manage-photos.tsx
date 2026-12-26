import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { PhotoSlot } from '@/domain/types';
import { useLanguage } from '@/i18n/LanguageProvider';
import { pickImage } from '@/services/device';
import { useProfile } from '@/state/ProfileProvider';
import { Colors } from '@/theme/colors';
import { ModalScreen } from '@/ui/ModalScreen';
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
    const result = await pickImage();
    if (result.status === 'failed') Alert.alert(t.photos_pickFailed);
    if (result.status === 'picked') await change(slot, result.uri);
  }

  return (
    <ModalScreen title={t.settings_managePhotos} onClose={() => router.back()}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <Text style={styles.subtitle}>{t.photos_manageSubtitle}</Text>

        <PhotoSlots photos={profile.photos} onPick={handlePick} onRemove={(slot) => change(slot, null)} disabled={busy} />

        <View style={styles.guideBox}>
          <Text style={styles.guideTitle}>{t.photos_guideTitle}</Text>
          <Text style={styles.guideText}>{t.photos_guide1}</Text>
          <Text style={styles.guideText}>{t.photos_guide2}</Text>
          <Text style={styles.guideText}>{t.photos_guide3}</Text>
        </View>
      </ScrollView>
    </ModalScreen>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24, paddingTop: 4 },
  subtitle: { fontSize: 13, color: Colors.medGray, marginBottom: 32, lineHeight: 18 },
  guideBox: { backgroundColor: Colors.white, padding: 16, borderRadius: 4, marginBottom: 32 },
  guideTitle: { fontSize: 13, fontWeight: '700', color: Colors.black, marginBottom: 8 },
  guideText: { fontSize: 13, color: Colors.medGray, lineHeight: 20 },
});
