import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { PhotoSlot, ProfilePhotos } from '@/domain/types';
import { useLanguage } from '@/i18n/LanguageProvider';
import { pickImage } from '@/services/device';
import { useOnboardingDraft } from '@/state/OnboardingDraft';
import { useProfile } from '@/state/ProfileProvider';
import { Colors } from '@/theme/colors';
import { PhotoSlots } from '@/ui/PhotoSlots';

export default function PhotosScreen() {
  const { t } = useLanguage();
  const { draft } = useOnboardingDraft();
  const { createProfile } = useProfile();
  const [photos, setPhotos] = useState<ProfilePhotos>({});
  const [saving, setSaving] = useState(false);

  // Reached without completing step 1 (e.g. deep link): go back to the form.
  if (!draft) return <Redirect href="/(onboarding)/measurements" />;
  const validDraft = draft;

  async function handlePick(slot: PhotoSlot) {
    const result = await pickImage({ aspect: [3, 4], allowsEditing: true });
    if (result.status === 'denied') Alert.alert(t.tryon_permissionNeeded, t.tryon_permissionMsg);
    if (result.status === 'picked') setPhotos((prev) => ({ ...prev, [slot]: result.uri }));
  }

  async function handleCreate(withPhotos: boolean) {
    setSaving(true);
    try {
      const profile = await createProfile(validDraft, withPhotos ? photos : {});
      router.replace({
        pathname: '/(onboarding)/created',
        params: { fashionId: profile.fashionId, firstName: profile.firstName },
      });
    } catch {
      Alert.alert(t.common_error, t.photos_saveFailed);
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <Text style={styles.step}>{t.photos_step}</Text>
        <Text style={styles.title}>{t.photos_title}</Text>
        <Text style={styles.subtitle}>{t.photos_subtitle}</Text>

        <PhotoSlots photos={photos} onPick={handlePick} disabled={saving} />

        <View style={styles.guideBox}>
          <Text style={styles.guideTitle}>{t.photos_guideTitle}</Text>
          <Text style={styles.guideText}>{t.photos_guide1}</Text>
          <Text style={styles.guideText}>{t.photos_guide2}</Text>
          <Text style={styles.guideText}>{t.photos_guide3}</Text>
        </View>

        <TouchableOpacity style={[styles.createBtn, saving && styles.createBtnDisabled]} onPress={() => handleCreate(true)} disabled={saving}>
          <Text style={styles.createBtnText}>{saving ? t.photos_creating : t.photos_create}</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.skipBtn} onPress={() => handleCreate(false)} disabled={saving}>
          <Text style={styles.skipBtnText}>{t.photos_skip}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.ivory },
  container: { flex: 1, padding: 24 },
  step: { fontSize: 11, letterSpacing: 3, color: Colors.gold, fontWeight: '700', marginBottom: 8 },
  title: { fontSize: 26, fontWeight: '300', color: Colors.black, marginBottom: 8 },
  subtitle: { fontSize: 13, color: Colors.medGray, marginBottom: 32, lineHeight: 18 },
  guideBox: { backgroundColor: Colors.white, padding: 16, borderRadius: 4, marginBottom: 32 },
  guideTitle: { fontSize: 13, fontWeight: '700', color: Colors.black, marginBottom: 8 },
  guideText: { fontSize: 13, color: Colors.medGray, lineHeight: 20 },
  createBtn: { backgroundColor: Colors.black, padding: 16, alignItems: 'center', borderRadius: 2 },
  createBtnDisabled: { backgroundColor: Colors.medGray },
  createBtnText: { color: Colors.white, fontSize: 14, fontWeight: '600', letterSpacing: 1 },
  skipBtn: { padding: 16, alignItems: 'center', marginTop: 4 },
  skipBtnText: { color: Colors.medGray, fontSize: 13 },
});
