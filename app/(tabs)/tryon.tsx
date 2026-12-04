import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GARMENT_CATEGORIES, isTryOnError } from '@/domain/tryon';
import type { GarmentCategory } from '@/domain/tryon';
import { isHttpsUrl } from '@/domain/url';
import { useLanguage } from '@/i18n/LanguageProvider';
import { categoryLabel, tryOnErrorMessage } from '@/i18n/format';
import type { Translations } from '@/i18n/translations';
import { openExternalUrl, pickImage, saveImageToLibrary, shareImage } from '@/services/device';
import { grantTryOnConsent, hasTryOnConsent } from '@/services/storage';
import { runTryOn } from '@/services/tryon';
import { useProfile } from '@/state/ProfileProvider';
import { Colors } from '@/theme/colors';
import { TryOnConsentModal } from '@/ui/TryOnConsentModal';

interface TryOnResult {
  imageUrl: string;
  /** The product link the user pasted, if that is how the garment was provided. */
  shopUrl: string | null;
}

export default function TryOnScreen() {
  const { t } = useLanguage();
  const { profile } = useProfile();
  const [productUrl, setProductUrl] = useState('');
  const [garmentImage, setGarmentImage] = useState<string | null>(null);
  const [category, setCategory] = useState<GarmentCategory>('tops');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TryOnResult | null>(null);
  const [pickedModelPhoto, setPickedModelPhoto] = useState<string | null>(null);
  const [consentVisible, setConsentVisible] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const modelPhoto = pickedModelPhoto ?? profile?.photos.front ?? null;

  // Stop polling when the screen goes away (account deleted, navigator unmounted).
  // Switching tabs keeps this screen mounted on purpose, so a running try-on can finish.
  useEffect(() => () => abortRef.current?.abort(), []);

  async function pick(onPicked: (uri: string) => void, aspect?: [number, number]) {
    const picked = await pickImage({ aspect });
    if (picked.status === 'denied') Alert.alert(t.tryon_permissionNeeded, t.tryon_permissionMsg);
    if (picked.status === 'picked') onPicked(picked.uri);
  }

  async function handleGenerate() {
    if (!modelPhoto) { Alert.alert(t.tryon_noModelPhoto, t.tryon_noModelPhotoMsg); return; }
    if (!productUrl.trim() && !garmentImage) { Alert.alert(t.tryon_addClothing, t.tryon_addClothingMsg); return; }
    if (!garmentImage && !isHttpsUrl(productUrl)) { Alert.alert(t.tryon_invalidUrl, t.tryon_invalidUrlMsg); return; }
    // Body photos are about to leave the device: require explicit, persisted consent first.
    if (!(await hasTryOnConsent())) { setConsentVisible(true); return; }
    await startTryOn(modelPhoto);
  }

  async function handleConsentAccept() {
    await grantTryOnConsent();
    setConsentVisible(false);
    if (modelPhoto) await startTryOn(modelPhoto);
  }

  async function startTryOn(modelPhotoUri: string) {
    const controller = new AbortController();
    abortRef.current = controller;
    const url = productUrl.trim();
    setLoading(true);
    setResult(null);
    try {
      const imageUrl = await runTryOn(
        {
          modelPhotoUri,
          garment: garmentImage ? { kind: 'file', uri: garmentImage } : { kind: 'url', url },
          category,
        },
        controller.signal,
      );
      setResult({ imageUrl, shopUrl: garmentImage ? null : url });
    } catch (error) {
      const code = isTryOnError(error) ? error.code : 'server';
      if (code !== 'aborted') Alert.alert(t.tryon_failedTitle, tryOnErrorMessage(t, code));
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setLoading(false);
    }
  }

  function handleReset() { setResult(null); setProductUrl(''); setGarmentImage(null); }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <Text style={styles.pageTitle}>{t.tryon_title}</Text>
        <Text style={styles.subtitle}>{t.tryon_subtitle}</Text>

        {result ? (
          <ResultView result={result} onReset={handleReset} t={t} />
        ) : (
          <>
            <Text style={styles.label}>{t.tryon_modelPhoto}</Text>
            <TouchableOpacity style={styles.modelPhotoBtn} onPress={() => pick(setPickedModelPhoto, [3, 4])} disabled={loading}>
              {modelPhoto
                ? <Image source={{ uri: modelPhoto }} style={styles.modelPhotoPreview} resizeMode="cover" />
                : <Text style={styles.uploadBtnText}>{t.tryon_addModelPhoto}</Text>}
            </TouchableOpacity>

            <Text style={styles.label}>{t.tryon_clothingItem}</Text>
            <View style={styles.inputRow}>
              <TextInput
                style={styles.urlInput} value={productUrl}
                onChangeText={(v) => { setProductUrl(v); setGarmentImage(null); }}
                placeholder={t.tryon_urlPlaceholder} placeholderTextColor={Colors.medGray}
                autoCapitalize="none" autoCorrect={false} keyboardType="url" editable={!loading}
              />
            </View>
            <Text style={styles.orDivider}>{t.tryon_or}</Text>
            <TouchableOpacity
              style={styles.uploadBtn} disabled={loading}
              onPress={() => pick((uri) => { setGarmentImage(uri); setProductUrl(''); })}
            >
              {garmentImage ? <Image source={{ uri: garmentImage }} style={styles.garmentPreview} /> : <Text style={styles.uploadBtnText}>{t.tryon_uploadGarment}</Text>}
            </TouchableOpacity>

            <Text style={styles.label}>{t.tryon_category}</Text>
            <View style={styles.categoryRow}>
              {GARMENT_CATEGORIES.map((cat) => (
                <TouchableOpacity key={cat} style={[styles.catBtn, category === cat && styles.catBtnActive]} onPress={() => setCategory(cat)} disabled={loading}>
                  <Text style={[styles.catBtnText, category === cat && styles.catBtnTextActive]}>{categoryLabel(t, cat)}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity style={[styles.generateBtn, loading && styles.generateBtnLoading]} onPress={handleGenerate} disabled={loading}>
              {loading ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <ActivityIndicator color={Colors.white} />
                  <Text style={styles.generateBtnText}>{t.tryon_generating}</Text>
                </View>
              ) : <Text style={styles.generateBtnText}>{t.tryon_generate}</Text>}
            </TouchableOpacity>

            {loading && (
              <>
                <Text style={styles.loadingNote}>{t.tryon_loadingNote}</Text>
                <TouchableOpacity style={styles.tryAnotherBtn} onPress={() => abortRef.current?.abort()}>
                  <Text style={styles.tryAnotherText}>{t.common_cancel}</Text>
                </TouchableOpacity>
              </>
            )}

            <View style={styles.infoBox}>
              <Text style={styles.infoTitle}>{t.tryon_howItWorks}</Text>
              <Text style={styles.infoText}>{t.tryon_how1}</Text>
              <Text style={styles.infoText}>{t.tryon_how2}</Text>
              <Text style={styles.infoText}>{t.tryon_how3}</Text>
            </View>
          </>
        )}
      </ScrollView>

      <TryOnConsentModal visible={consentVisible} onAccept={handleConsentAccept} onDecline={() => setConsentVisible(false)} />
    </SafeAreaView>
  );
}

function ResultView({ result, onReset, t }: { result: TryOnResult; onReset: () => void; t: Translations }) {
  const [busy, setBusy] = useState(false);
  const shopUrl = result.shopUrl;

  async function handleSave() {
    setBusy(true);
    try {
      const outcome = await saveImageToLibrary(result.imageUrl);
      if (outcome === 'saved') Alert.alert(t.tryon_saved);
      else Alert.alert(t.tryon_permissionNeeded, t.tryon_permissionMsg);
    } catch {
      Alert.alert(t.tryon_saveFailed);
    } finally {
      setBusy(false);
    }
  }

  async function handleShare() {
    setBusy(true);
    try {
      const outcome = await shareImage(result.imageUrl);
      if (outcome === 'unavailable') Alert.alert(t.tryon_shareUnavailable);
    } catch {
      Alert.alert(t.tryon_shareFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View>
      <Text style={styles.resultLabel}>{t.tryon_result}</Text>
      <Image source={{ uri: result.imageUrl }} style={styles.resultImage} resizeMode="cover" />
      <View style={[styles.resultActions, busy && styles.resultActionsBusy]}>
        <TouchableOpacity style={styles.resultBtn} onPress={handleSave} disabled={busy}>
          <Text style={styles.resultBtnText}>{t.tryon_save}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.resultBtn} onPress={handleShare} disabled={busy}>
          <Text style={styles.resultBtnText}>{t.tryon_share}</Text>
        </TouchableOpacity>
        {shopUrl ? (
          <TouchableOpacity style={[styles.resultBtn, styles.shopBtn]} onPress={() => openExternalUrl(shopUrl)}>
            <Text style={[styles.resultBtnText, { color: Colors.white }]}>{t.tryon_shop}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <TouchableOpacity style={styles.tryAnotherBtn} onPress={onReset}>
        <Text style={styles.tryAnotherText}>{t.tryon_tryAnother}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.ivory },
  scroll: { padding: 20, paddingBottom: 48 },
  pageTitle: { fontSize: 12, letterSpacing: 4, fontWeight: '700', color: Colors.black, marginBottom: 4 },
  subtitle: { fontSize: 14, color: Colors.medGray, marginBottom: 28 },
  label: { fontSize: 10, letterSpacing: 3, fontWeight: '700', color: Colors.medGray, marginBottom: 10 },
  inputRow: { marginBottom: 8 },
  urlInput: { borderWidth: 1, borderColor: Colors.lightGray, borderRadius: 4, padding: 14, fontSize: 14, color: Colors.black, backgroundColor: Colors.white },
  orDivider: { textAlign: 'center', color: Colors.medGray, fontSize: 12, marginVertical: 12 },
  uploadBtn: { borderWidth: 1, borderColor: Colors.lightGray, borderStyle: 'dashed', borderRadius: 4, height: 100, justifyContent: 'center', alignItems: 'center', marginBottom: 28, overflow: 'hidden' },
  uploadBtnText: { color: Colors.medGray, fontSize: 14 },
  garmentPreview: { width: '100%', height: '100%' },
  categoryRow: { flexDirection: 'row', gap: 8, marginBottom: 28 },
  catBtn: { flex: 1, paddingVertical: 10, borderWidth: 1, borderColor: Colors.lightGray, borderRadius: 20, alignItems: 'center' },
  catBtnActive: { backgroundColor: Colors.black, borderColor: Colors.black },
  catBtnText: { fontSize: 11, color: Colors.medGray, fontWeight: '600' },
  catBtnTextActive: { color: Colors.white },
  generateBtn: { backgroundColor: Colors.black, padding: 16, borderRadius: 2, alignItems: 'center', marginBottom: 12 },
  generateBtnLoading: { backgroundColor: Colors.medGray },
  generateBtnText: { color: Colors.white, fontSize: 14, fontWeight: '600', letterSpacing: 1 },
  loadingNote: { textAlign: 'center', color: Colors.medGray, fontSize: 12 },
  infoBox: { backgroundColor: Colors.white, borderRadius: 8, padding: 16, marginTop: 8 },
  infoTitle: { fontWeight: '700', fontSize: 13, color: Colors.black, marginBottom: 8 },
  infoText: { fontSize: 13, color: Colors.medGray, lineHeight: 20, marginBottom: 4 },
  resultLabel: { fontSize: 10, letterSpacing: 3, fontWeight: '700', color: Colors.gold, marginBottom: 12 },
  resultImage: { width: '100%', aspectRatio: 0.7, borderRadius: 8, marginBottom: 16 },
  resultActions: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  resultActionsBusy: { opacity: 0.5 },
  resultBtn: { flex: 1, paddingVertical: 12, borderWidth: 1, borderColor: Colors.lightGray, borderRadius: 4, alignItems: 'center' },
  shopBtn: { backgroundColor: Colors.black, borderColor: Colors.black },
  resultBtnText: { fontSize: 13, fontWeight: '600', color: Colors.black },
  tryAnotherBtn: { padding: 16, alignItems: 'center' },
  tryAnotherText: { color: Colors.medGray, fontSize: 13 },
  modelPhotoBtn: { borderWidth: 1, borderColor: Colors.lightGray, borderStyle: 'dashed', borderRadius: 4, height: 140, justifyContent: 'center', alignItems: 'center', marginBottom: 28, overflow: 'hidden' },
  modelPhotoPreview: { width: '100%', height: '100%' },
});
