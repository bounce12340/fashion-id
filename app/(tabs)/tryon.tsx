import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Image, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { env } from '@/config/env';
import { GARMENT_CATEGORIES, isTryOnError } from '@/domain/tryon';
import type { GarmentCategory, TryOnErrorCode } from '@/domain/tryon';
import { isHttpsUrl } from '@/domain/url';
import { useLanguage } from '@/i18n/LanguageProvider';
import { categoryLabel, tryOnErrorMessage } from '@/i18n/format';
import { openExternalUrl, pickImage } from '@/services/device';
import { grantTryOnConsent, hasTryOnConsent } from '@/services/storage';
import { cancelTryOn, getPendingTryOn, isTryOnConfigured, listTryOnHistory, resumeTryOn, runTryOn } from '@/services/tryon';
import type { TryOnOutcome } from '@/services/tryon';
import { useProfile } from '@/state/ProfileProvider';
import { Colors } from '@/theme/colors';
import { TryOnConsentModal } from '@/ui/TryOnConsentModal';
import { TryOnResultView } from '@/ui/TryOnResultView';

type Phase = 'idle' | 'generating' | 'resuming';

export default function TryOnScreen() {
  const { t } = useLanguage();
  const { profile } = useProfile();
  const [productUrl, setProductUrl] = useState('');
  const [garmentImage, setGarmentImage] = useState<string | null>(null);
  const [category, setCategory] = useState<GarmentCategory>('tops');
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<TryOnErrorCode | null>(null);
  /** An already paid job is still waiting to be continued or discarded. */
  const [unfinished, setUnfinished] = useState(false);
  const [result, setResult] = useState<TryOnOutcome | null>(null);
  const [pickedModelPhoto, setPickedModelPhoto] = useState<string | null>(null);
  const [consentVisible, setConsentVisible] = useState(false);
  // Refs, because a second tap can arrive before React has re-rendered the disabled button.
  const starting = useRef(false);
  const following = useRef(false);

  const modelPhoto = pickedModelPhoto ?? profile?.photos.front ?? null;
  const loading = phase !== 'idle';
  const locked = loading || !isTryOnConfigured;

  /** Shows the progress and outcome of a try-on. It keeps running in the service if this screen goes away. */
  const follow = useCallback(async (kind: Phase, work: () => Promise<TryOnOutcome | null>) => {
    if (following.current) return;
    following.current = true;
    setPhase(kind);
    setError(null);
    setUnfinished(false);
    try {
      const outcome = await work();
      if (outcome) setResult(outcome);
    } catch (failure) {
      const code = isTryOnError(failure) ? failure.code : 'server';
      if (code !== 'aborted') {
        setError(code);
        setUnfinished((await getPendingTryOn().catch(() => null)) !== null);
      }
    } finally {
      following.current = false;
      setPhase('idle');
    }
  }, []);

  const resume = useCallback(async () => {
    if (!isTryOnConfigured || following.current) return;
    if (await getPendingTryOn().catch(() => null)) await follow('resuming', resumeTryOn);
    else setUnfinished(false);
  }, [follow]);

  // Continue a job left over from the last session, and again whenever the app returns to the foreground.
  useEffect(() => {
    void resume();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void resume();
    });
    return () => subscription.remove();
  }, [resume]);

  // The result is shown from its history file, which the user can delete on the history screen.
  useFocusEffect(
    useCallback(() => {
      if (!result?.savedToHistory) return;
      listTryOnHistory().then(
        (items) => {
          if (!items.some((item) => item.id === result.id)) setResult((current) => (current === result ? null : current));
        },
        () => undefined, // An unreadable list does not mean that the file is gone.
      );
    }, [result]),
  );

  async function pick(onPicked: (uri: string) => void) {
    const picked = await pickImage();
    if (picked.status === 'failed') Alert.alert(t.photos_pickFailed);
    if (picked.status === 'picked') onPicked(picked.uri);
  }

  /** Runs one start attempt at a time, including the checks before it. */
  async function startOnce(work: () => Promise<void>) {
    if (starting.current || following.current) return;
    starting.current = true;
    try {
      await work();
    } finally {
      starting.current = false;
    }
  }

  function handleGenerate() {
    if (!modelPhoto) { Alert.alert(t.tryon_noModelPhoto, t.tryon_noModelPhotoMsg); return; }
    if (!productUrl.trim() && !garmentImage) { Alert.alert(t.tryon_addClothing, t.tryon_addClothingMsg); return; }
    if (!garmentImage && !isHttpsUrl(productUrl)) { Alert.alert(t.tryon_invalidUrl, t.tryon_invalidUrlMsg); return; }
    void startOnce(async () => {
      // A new job would replace the unfinished one, which has already been paid for.
      if (await getPendingTryOn().catch(() => null)) { setUnfinished(true); return; }
      // Body photos are about to leave the device: require explicit, persisted consent first.
      if (!(await hasTryOnConsent().catch(() => false))) { setConsentVisible(true); return; }
      await generate(modelPhoto);
    });
  }

  function handleConsentAccept() {
    void startOnce(async () => {
      try {
        await grantTryOnConsent();
      } catch {
        Alert.alert(t.common_error);
        return;
      }
      setConsentVisible(false);
      if (modelPhoto) await generate(modelPhoto);
    });
  }

  function generate(modelPhotoUri: string) {
    return follow('generating', () =>
      runTryOn({
        modelPhotoUri,
        garment: garmentImage ? { kind: 'file', uri: garmentImage } : { kind: 'url', url: productUrl.trim() },
        category,
      }),
    );
  }

  async function handleCancel() {
    try {
      await cancelTryOn();
      setUnfinished(false);
      setError(null);
    } catch {
      Alert.alert(t.common_error);
    }
  }

  async function handleOpenPrivacy(url: string) {
    if (!(await openExternalUrl(url))) Alert.alert(t.common_linkFailed);
  }

  function handleReset() { setResult(null); setProductUrl(''); setGarmentImage(null); }

  const { privacyPolicyUrl } = env;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={styles.titleRow}>
          <Text style={styles.pageTitle}>{t.tryon_title}</Text>
          <TouchableOpacity onPress={() => router.push('/tryon-history')} hitSlop={12} accessibilityRole="button">
            <Text style={styles.historyLink}>{t.history_label} ›</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.subtitle}>{t.tryon_subtitle}</Text>

        {!isTryOnConfigured && (
          <View style={styles.notice}>
            <Text style={styles.noticeTitle}>{t.tryon_unavailableTitle}</Text>
            <Text style={styles.noticeText}>{t.tryon_errNotConfigured}</Text>
          </View>
        )}

        {result ? (
          <>
            <Text style={styles.resultLabel}>{t.tryon_result}</Text>
            <TryOnResultView tryOnId={result.id} imageUri={result.imageUri} shopUrl={result.shopUrl} />
            {!result.savedToHistory && <Text style={styles.noticeText}>{t.tryon_notInHistory}</Text>}
            <TouchableOpacity style={styles.secondaryBtn} onPress={handleReset} accessibilityRole="button">
              <Text style={styles.secondaryText}>{t.tryon_tryAnother}</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <Text style={styles.label}>{t.tryon_modelPhoto}</Text>
            <TouchableOpacity style={styles.modelPhotoBtn} onPress={() => pick(setPickedModelPhoto)} disabled={locked} accessibilityRole="button" accessibilityLabel={t.tryon_addModelPhoto}>
              {modelPhoto
                ? <Image source={{ uri: modelPhoto }} style={styles.preview} resizeMode="contain" />
                : <Text style={styles.uploadBtnText}>{t.tryon_addModelPhoto}</Text>}
            </TouchableOpacity>

            <Text style={styles.label}>{t.tryon_clothingItem}</Text>
            <TextInput
              style={styles.urlInput} value={productUrl}
              onChangeText={(v) => { setProductUrl(v); setGarmentImage(null); }}
              placeholder={t.tryon_urlPlaceholder} placeholderTextColor={Colors.medGray} accessibilityLabel={t.tryon_urlPlaceholder}
              autoCapitalize="none" autoCorrect={false} keyboardType="url" editable={!locked}
            />
            <Text style={styles.orDivider}>{t.tryon_or}</Text>
            <TouchableOpacity
              style={styles.uploadBtn} disabled={locked} accessibilityRole="button" accessibilityLabel={t.tryon_uploadGarment}
              onPress={() => pick((uri) => { setGarmentImage(uri); setProductUrl(''); })}
            >
              {garmentImage ? <Image source={{ uri: garmentImage }} style={styles.preview} resizeMode="contain" /> : <Text style={styles.uploadBtnText}>{t.tryon_uploadGarment}</Text>}
            </TouchableOpacity>

            <Text style={styles.label}>{t.tryon_category}</Text>
            <View style={styles.categoryRow}>
              {GARMENT_CATEGORIES.map((cat) => (
                <TouchableOpacity
                  key={cat} style={[styles.catBtn, category === cat && styles.catBtnActive]} onPress={() => setCategory(cat)} disabled={locked}
                  accessibilityRole="button" accessibilityState={{ selected: category === cat }}
                >
                  <Text style={[styles.catBtnText, category === cat && styles.catBtnTextActive]}>{categoryLabel(t, cat)}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {error ? (
              <View style={[styles.notice, styles.noticeError]} accessibilityLiveRegion="polite">
                <Text style={styles.noticeTitle}>{t.tryon_failedTitle}</Text>
                <Text style={styles.noticeText}>{tryOnErrorMessage(t, error)}</Text>
              </View>
            ) : null}

            {unfinished ? (
              <View style={styles.notice}>
                <Text style={styles.noticeTitle}>{t.tryon_pendingTitle}</Text>
                <Text style={styles.noticeText}>{t.tryon_pendingMsg}</Text>
                <TouchableOpacity style={[styles.generateBtn, styles.continueBtn]} onPress={resume} accessibilityRole="button">
                  <Text style={styles.generateBtnText}>{t.tryon_pendingContinue}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.secondaryBtn} onPress={handleCancel} accessibilityRole="button">
                  <Text style={styles.secondaryText}>{t.tryon_pendingDiscard}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={[styles.generateBtn, locked && styles.generateBtnDisabled]} onPress={handleGenerate} disabled={locked}
                accessibilityRole="button" accessibilityState={{ disabled: locked, busy: loading }}
              >
                {loading ? (
                  <View style={styles.loadingRow}>
                    <ActivityIndicator color={Colors.white} />
                    <Text style={styles.generateBtnText}>{phase === 'resuming' ? t.tryon_resuming : t.tryon_generating}</Text>
                  </View>
                ) : <Text style={styles.generateBtnText}>{t.tryon_generate}</Text>}
              </TouchableOpacity>
            )}

            {loading && (
              <>
                <Text style={styles.loadingNote}>{t.tryon_loadingNote}</Text>
                <TouchableOpacity style={styles.secondaryBtn} onPress={handleCancel} accessibilityRole="button">
                  <Text style={styles.secondaryText}>{t.common_cancel}</Text>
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

      <TryOnConsentModal
        visible={consentVisible}
        onAccept={handleConsentAccept}
        onDecline={() => setConsentVisible(false)}
        onOpenPrivacy={privacyPolicyUrl ? () => handleOpenPrivacy(privacyPolicyUrl) : undefined}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.ivory },
  scroll: { padding: 20, paddingBottom: 48 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 4 },
  pageTitle: { fontSize: 12, letterSpacing: 4, fontWeight: '700', color: Colors.black },
  historyLink: { fontSize: 13, color: Colors.medGray },
  subtitle: { fontSize: 14, color: Colors.medGray, marginBottom: 28 },
  label: { fontSize: 10, letterSpacing: 3, fontWeight: '700', color: Colors.medGray, marginBottom: 10 },
  modelPhotoBtn: { borderWidth: 1, borderColor: Colors.lightGray, borderStyle: 'dashed', borderRadius: 4, height: 200, justifyContent: 'center', alignItems: 'center', marginBottom: 28, overflow: 'hidden' },
  preview: { width: '100%', height: '100%' },
  urlInput: { borderWidth: 1, borderColor: Colors.lightGray, borderRadius: 4, padding: 14, fontSize: 14, color: Colors.black, backgroundColor: Colors.white, marginBottom: 8 },
  orDivider: { textAlign: 'center', color: Colors.medGray, fontSize: 12, marginVertical: 12 },
  uploadBtn: { borderWidth: 1, borderColor: Colors.lightGray, borderStyle: 'dashed', borderRadius: 4, height: 120, justifyContent: 'center', alignItems: 'center', marginBottom: 28, overflow: 'hidden' },
  uploadBtnText: { color: Colors.medGray, fontSize: 14 },
  categoryRow: { flexDirection: 'row', gap: 8, marginBottom: 28 },
  catBtn: { flex: 1, paddingVertical: 10, borderWidth: 1, borderColor: Colors.lightGray, borderRadius: 20, alignItems: 'center' },
  catBtnActive: { backgroundColor: Colors.black, borderColor: Colors.black },
  catBtnText: { fontSize: 11, color: Colors.medGray, fontWeight: '600' },
  catBtnTextActive: { color: Colors.white },
  notice: { backgroundColor: Colors.white, borderRadius: 8, borderLeftWidth: 3, borderLeftColor: Colors.gold, padding: 16, marginBottom: 20 },
  noticeError: { borderLeftColor: Colors.error },
  noticeTitle: { fontSize: 14, fontWeight: '700', color: Colors.black, marginBottom: 6 },
  noticeText: { fontSize: 13, color: Colors.medGray, lineHeight: 20 },
  generateBtn: { backgroundColor: Colors.black, padding: 16, borderRadius: 2, alignItems: 'center', marginBottom: 12 },
  continueBtn: { marginTop: 16, marginBottom: 0 },
  generateBtnDisabled: { backgroundColor: Colors.disabled },
  generateBtnText: { color: Colors.white, fontSize: 14, fontWeight: '600', letterSpacing: 1 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  loadingNote: { textAlign: 'center', color: Colors.medGray, fontSize: 12, lineHeight: 18 },
  secondaryBtn: { padding: 16, alignItems: 'center' },
  secondaryText: { color: Colors.medGray, fontSize: 13 },
  infoBox: { backgroundColor: Colors.white, borderRadius: 8, padding: 16, marginTop: 8 },
  infoTitle: { fontWeight: '700', fontSize: 13, color: Colors.black, marginBottom: 8 },
  infoText: { fontSize: 13, color: Colors.medGray, lineHeight: 20, marginBottom: 4 },
  resultLabel: { fontSize: 10, letterSpacing: 3, fontWeight: '700', color: Colors.goldText, marginBottom: 12 },
});
