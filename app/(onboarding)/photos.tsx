import { Redirect, router } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { isProfileExistsError } from '@/domain/profile';
import type { PhotoSlot } from '@/domain/types';
import { useLanguage } from '@/i18n/LanguageProvider';
import { pickImage } from '@/services/device';
import { useOnboardingDraft } from '@/state/OnboardingDraft';
import { useProfile } from '@/state/ProfileProvider';
import { Colors } from '@/theme/colors';
import { PhotoSlots } from '@/ui/PhotoSlots';

export default function PhotosScreen() {
  const { t } = useLanguage();
  const { draft, photos, setPhoto } = useOnboardingDraft();
  const { createProfile, reload } = useProfile();
  const [saving, setSaving] = useState(false);
  const creating = useRef(false);

  // Reached without completing step 1 (e.g. deep link): go back to the form.
  if (!draft) return <Redirect href="/(onboarding)/measurements" />;
  const validDraft = draft;
  const hasPhotos = Object.values(photos).some(Boolean);

  async function handlePick(slot: PhotoSlot) {
    const result = await pickImage();
    if (result.status === 'failed') Alert.alert(t.photos_pickFailed);
    if (result.status === 'picked') setPhoto(slot, result.uri);
  }

  async function handleCreate() {
    if (creating.current) return;
    creating.current = true;
    setSaving(true);
    try {
      const profile = await createProfile(validDraft, photos);
      // Empty the stack first: going back from the finished ID must not lead into the form again.
      if (router.canDismiss()) router.dismissAll();
      router.replace({
        pathname: '/(onboarding)/created',
        params: { fashionId: profile.fashionId, firstName: profile.firstName },
      });
    } catch (error) {
      creating.current = false;
      setSaving(false);
      if (isProfileExistsError(error)) {
        Alert.alert(t.created_exists);
        await reload();
        router.replace('/');
      } else {
        Alert.alert(t.created_failed);
      }
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <Text style={styles.step}>{t.photos_step}</Text>
        <Text style={styles.title}>{t.photos_title}</Text>
        <Text style={styles.subtitle}>{t.photos_subtitle}</Text>

        <PhotoSlots photos={photos} onPick={handlePick} onRemove={(slot) => setPhoto(slot, null)} disabled={saving} />

        <View style={styles.guideBox}>
          <Text style={styles.guideTitle}>{t.photos_guideTitle}</Text>
          <Text style={styles.guideText}>{t.photos_guide1}</Text>
          <Text style={styles.guideText}>{t.photos_guide2}</Text>
          <Text style={styles.guideText}>{t.photos_guide3}</Text>
        </View>

        <TouchableOpacity
          style={[styles.createBtn, saving && styles.createBtnDisabled]}
          onPress={handleCreate}
          disabled={saving}
          accessibilityRole="button"
        >
          <Text style={styles.createBtnText}>
            {saving ? t.photos_creating : hasPhotos ? t.photos_create : t.photos_skip}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} disabled={saving} accessibilityRole="button">
          <Text style={styles.backBtnText}>{t.common_back}</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.ivory },
  container: { padding: 24 },
  step: { fontSize: 11, letterSpacing: 3, color: Colors.goldText, fontWeight: '700', marginBottom: 8 },
  title: { fontSize: 26, fontWeight: '300', color: Colors.black, marginBottom: 8 },
  subtitle: { fontSize: 13, color: Colors.medGray, marginBottom: 32, lineHeight: 18 },
  guideBox: { backgroundColor: Colors.white, padding: 16, borderRadius: 4, marginBottom: 32 },
  guideTitle: { fontSize: 13, fontWeight: '700', color: Colors.black, marginBottom: 8 },
  guideText: { fontSize: 13, color: Colors.medGray, lineHeight: 20 },
  createBtn: { backgroundColor: Colors.black, padding: 16, alignItems: 'center', borderRadius: 2 },
  createBtnDisabled: { backgroundColor: Colors.disabled },
  createBtnText: { color: Colors.white, fontSize: 14, fontWeight: '600', letterSpacing: 1 },
  backBtn: { padding: 16, alignItems: 'center', marginTop: 4 },
  backBtnText: { color: Colors.medGray, fontSize: 13 },
});
