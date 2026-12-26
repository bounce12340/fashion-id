import { useState } from 'react';
import { ActivityIndicator, Alert, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLanguage } from '@/i18n/LanguageProvider';
import { openExternalUrl, openSettings, saveImageToLibrary, shareImage } from '@/services/device';
import { Colors } from '@/theme/colors';
import { ReportModal } from './ReportModal';

interface Props {
  tryOnId: string;
  /** Local file or https URL. */
  imageUri: string;
  /** Product page the garment came from, or null. */
  shopUrl: string | null;
}

/** A generated image with everything the user can do with it. Used for a fresh result and in the history. */
export function TryOnResultView({ tryOnId, imageUri, shopUrl }: Props) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(false);

  async function handleSave() {
    setBusy(true);
    try {
      const outcome = await saveImageToLibrary(imageUri);
      if (outcome.status === 'saved') Alert.alert(t.tryon_saved);
      else if (outcome.canAskAgain) Alert.alert(t.tryon_permissionNeeded, t.tryon_permissionMsg);
      else {
        Alert.alert(t.tryon_permissionNeeded, t.tryon_permissionMsg, [
          { text: t.common_cancel, style: 'cancel' },
          { text: t.common_openSettings, onPress: () => void openSettings() },
        ]);
      }
    } catch {
      Alert.alert(t.tryon_saveFailed);
    } finally {
      setBusy(false);
    }
  }

  async function handleShare() {
    setBusy(true);
    try {
      if ((await shareImage(imageUri)) === 'unavailable') Alert.alert(t.tryon_shareUnavailable);
    } catch {
      Alert.alert(t.tryon_shareFailed);
    } finally {
      setBusy(false);
    }
  }

  async function handleShop(url: string) {
    if (!(await openExternalUrl(url))) Alert.alert(t.common_linkFailed);
  }

  return (
    <View>
      <ResultImage key={imageUri} uri={imageUri} />
      <Text style={styles.aiNote}>{t.tryon_aiNote}</Text>
      <View style={[styles.actions, busy && styles.actionsBusy]}>
        <TouchableOpacity style={styles.btn} onPress={handleSave} disabled={busy} accessibilityRole="button">
          <Text style={styles.btnText}>{t.tryon_save}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.btn} onPress={handleShare} disabled={busy} accessibilityRole="button">
          <Text style={styles.btnText}>{t.tryon_share}</Text>
        </TouchableOpacity>
        {shopUrl ? (
          <TouchableOpacity style={[styles.btn, styles.shopBtn]} onPress={() => handleShop(shopUrl)} accessibilityRole="link">
            <Text style={[styles.btnText, styles.shopBtnText]}>{t.tryon_shop}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <TouchableOpacity style={styles.reportBtn} onPress={() => setReporting(true)} accessibilityRole="button">
        <Text style={styles.reportText}>{t.report_button}</Text>
      </TouchableOpacity>
      {reporting ? <ReportModal tryOnId={tryOnId} onClose={() => setReporting(false)} /> : null}
    </View>
  );
}

const DEFAULT_RATIO = 0.75;

function ResultImage({ uri }: { uri: string }) {
  const { t } = useLanguage();
  const [status, setStatus] = useState<'loading' | 'loaded' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  // The result keeps the proportions of the user's photo; a fixed ratio would cut off head or feet.
  const [ratio, setRatio] = useState(DEFAULT_RATIO);

  function retry() {
    setStatus('loading');
    setAttempt((n) => n + 1);
  }

  return (
    <View style={[styles.imageBox, { aspectRatio: ratio }]}>
      {status === 'failed' ? (
        <View style={styles.imageOverlay}>
          <Text style={styles.imageError}>{t.tryon_imageFailed}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={retry} accessibilityRole="button">
            <Text style={styles.btnText}>{t.common_retry}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <Image
            key={attempt}
            source={{ uri }}
            style={styles.image}
            resizeMode="contain"
            accessibilityLabel={t.tryon_aiNote}
            onLoad={({ nativeEvent }) => {
              const { width, height } = nativeEvent.source;
              if (width > 0 && height > 0) setRatio(width / height);
              setStatus('loaded');
            }}
            onError={() => setStatus('failed')}
          />
          {status === 'loading' ? (
            <View style={styles.imageOverlay} pointerEvents="none">
              <ActivityIndicator color={Colors.gold} />
            </View>
          ) : (
            <Text style={styles.aiLabel}>{t.tryon_aiLabel}</Text>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  imageBox: { width: '100%', borderRadius: 8, overflow: 'hidden', backgroundColor: Colors.lightGray, marginBottom: 12 },
  image: { width: '100%', height: '100%' },
  imageOverlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center', gap: 12, padding: 20 },
  imageError: { fontSize: 13, color: Colors.black, textAlign: 'center' },
  retryBtn: { paddingVertical: 10, paddingHorizontal: 20, borderRadius: 4, backgroundColor: Colors.white },
  aiLabel: { position: 'absolute', left: 10, bottom: 10, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, overflow: 'hidden', backgroundColor: 'rgba(26,26,26,0.75)', color: Colors.white, fontSize: 11, fontWeight: '700' },
  aiNote: { fontSize: 12, color: Colors.medGray, lineHeight: 18, marginBottom: 16 },
  actions: { flexDirection: 'row', gap: 10, marginBottom: 4 },
  actionsBusy: { opacity: 0.5 },
  btn: { flex: 1, paddingVertical: 12, borderWidth: 1, borderColor: Colors.lightGray, borderRadius: 4, alignItems: 'center' },
  btnText: { fontSize: 13, fontWeight: '600', color: Colors.black },
  shopBtn: { backgroundColor: Colors.black, borderColor: Colors.black },
  shopBtnText: { color: Colors.white },
  reportBtn: { paddingVertical: 12, alignItems: 'center' },
  reportText: { fontSize: 13, color: Colors.medGray, textDecorationLine: 'underline' },
});
