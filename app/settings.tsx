import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { serializeProfileForExport } from '@/domain/profile';
import { useLanguage } from '@/i18n/LanguageProvider';
import { unitLabel } from '@/i18n/format';
import { LANGUAGE_NAMES } from '@/i18n/translations';
import type { Language } from '@/i18n/translations';
import { copyText, shareText } from '@/services/device';
import { hasTryOnConsent, revokeTryOnConsent } from '@/services/storage';
import { useProfile } from '@/state/ProfileProvider';
import { Colors } from '@/theme/colors';
import appConfig from '../app.json';

export default function SettingsScreen() {
  const { t, language, setLanguage } = useLanguage();
  const { profile, deleteAccount } = useProfile();
  const [copied, setCopied] = useState(false);
  const [consent, setConsent] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);

  useEffect(() => {
    hasTryOnConsent().then(setConsent).catch(() => setConsent(false));
  }, []);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function handleCopy(fashionId: string) {
    try {
      await copyText(fashionId);
      setCopied(true);
    } catch {
      Alert.alert(t.common_error);
    }
  }

  async function handleExport() {
    if (!profile) return;
    try {
      await shareText(serializeProfileForExport(profile, new Date()));
    } catch {
      Alert.alert(t.common_error);
    }
  }

  function handleDeleteAccount() {
    Alert.alert(t.settings_deleteTitle, t.settings_deleteMessage, [
      { text: t.common_cancel, style: 'cancel' },
      {
        text: t.settings_deleteConfirm,
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteAccount();
            // Close this modal first so the onboarding stack fully replaces the tabs.
            if (router.canDismiss()) router.dismissAll();
            router.replace('/(onboarding)/welcome');
          } catch {
            Alert.alert(t.common_error);
          }
        },
      },
    ]);
  }

  // Languages are listed inline: Android alerts show at most 3 buttons, so an Alert cannot offer all 5.
  async function handleSelectLanguage(lang: Language) {
    setLanguageOpen(false);
    try {
      await setLanguage(lang);
    } catch {
      // The language still applies for this session; only persisting it failed.
    }
  }

  function handleConsent() {
    Alert.alert(t.settings_consentRevokeTitle, t.settings_consentRevokeMsg, [
      { text: t.common_cancel, style: 'cancel' },
      {
        text: t.settings_consentRevoke,
        style: 'destructive',
        onPress: async () => {
          await revokeTryOnConsent();
          setConsent(false);
        },
      },
    ]);
  }

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        {profile && (
          <View style={styles.idBadge}>
            <Text style={styles.idLabel}>{t.settings_yourFashionId}</Text>
            <Text style={styles.idCode}>{profile.fashionId}</Text>
            <TouchableOpacity onPress={() => handleCopy(profile.fashionId)} hitSlop={12}>
              <Text style={styles.copyBtn}>{copied ? t.settings_copied : t.settings_copyId}</Text>
            </TouchableOpacity>
          </View>
        )}

        <Text style={styles.sectionLabel}>{t.settings_account}</Text>
        <View style={styles.section}>
          <SettingsRow label={t.settings_editMeasurements} onPress={() => router.push('/edit-profile')} />
          <SettingsRow label={t.settings_managePhotos} onPress={() => router.push('/manage-photos')} />
          <SettingsRow label={t.settings_exportData} onPress={handleExport} />
        </View>

        <Text style={styles.sectionLabel}>{t.settings_preferences}</Text>
        <View style={styles.section}>
          {profile && <SettingsRow label={t.settings_measurementUnits} value={unitLabel(t, profile.unit)} onPress={() => router.push('/edit-profile')} />}
          <SettingsRow
            label={languageOpen ? t.settings_selectLanguage : t.settings_language}
            value={LANGUAGE_NAMES[language]}
            onPress={() => setLanguageOpen((open) => !open)}
          />
          {languageOpen &&
            (Object.keys(LANGUAGE_NAMES) as Language[]).map((lang) => (
              <SettingsRow
                key={lang}
                label={`    ${LANGUAGE_NAMES[lang]}`}
                value={lang === language ? '✓' : undefined}
                onPress={() => handleSelectLanguage(lang)}
              />
            ))}
          <SettingsRow
            label={t.settings_tryonConsent}
            value={consent ? t.settings_consentGranted : t.settings_consentNotGranted}
            onPress={consent ? handleConsent : undefined}
          />
          <SettingsRow label={t.settings_notifications} comingSoon={t.settings_comingSoon} />
        </View>

        <Text style={styles.sectionLabel}>{t.settings_about}</Text>
        <View style={styles.section}>
          <SettingsRow label={t.settings_privacy} comingSoon={t.settings_comingSoon} />
          <SettingsRow label={t.settings_terms} comingSoon={t.settings_comingSoon} />
          <SettingsRow label={t.settings_version} value={appConfig.expo.version} />
        </View>

        <TouchableOpacity style={styles.deleteBtn} onPress={handleDeleteAccount}>
          <Text style={styles.deleteBtnText}>{t.settings_deleteAccount}</Text>
        </TouchableOpacity>

        <Text style={styles.ccpaNote}>{t.settings_ccpa}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

/**
 * - `onPress`     → tappable row with a chevron
 * - `comingSoon`  → visibly disabled row with a "Coming soon" badge (feature not built yet)
 * - neither       → read-only information row
 */
function SettingsRow({ label, value, onPress, comingSoon }: {
  label: string;
  value?: string;
  onPress?: () => void;
  comingSoon?: string;
}) {
  const content = (
    <>
      <Text style={[styles.rowLabel, comingSoon ? styles.rowLabelDisabled : null]}>{label}</Text>
      <View style={styles.rowRight}>
        {value ? <Text style={styles.rowValue}>{value}</Text> : null}
        {comingSoon ? <Text style={styles.badge}>{comingSoon}</Text> : null}
        {onPress ? <Text style={styles.rowArrow}>›</Text> : null}
      </View>
    </>
  );
  if (!onPress) {
    return <View style={styles.row} accessibilityState={{ disabled: Boolean(comingSoon) }}>{content}</View>;
  }
  return <TouchableOpacity style={styles.row} onPress={onPress}>{content}</TouchableOpacity>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.ivory },
  scroll: { padding: 20, paddingBottom: 48 },
  idBadge: { backgroundColor: Colors.black, borderRadius: 8, padding: 20, marginBottom: 28, alignItems: 'center' },
  idLabel: { fontSize: 10, letterSpacing: 3, color: Colors.gold, fontWeight: '700', marginBottom: 8 },
  idCode: { fontSize: 22, fontWeight: '600', color: Colors.white, letterSpacing: 3, marginBottom: 12 },
  copyBtn: { color: Colors.medGray, fontSize: 13 },
  sectionLabel: { fontSize: 10, letterSpacing: 3, fontWeight: '700', color: Colors.medGray, marginBottom: 8 },
  section: { backgroundColor: Colors.white, borderRadius: 8, overflow: 'hidden', marginBottom: 24 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14, borderBottomWidth: 1, borderBottomColor: Colors.lightGray },
  rowLabel: { fontSize: 14, color: Colors.black },
  rowLabelDisabled: { color: Colors.medGray },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowValue: { fontSize: 13, color: Colors.medGray },
  rowArrow: { fontSize: 18, color: Colors.medGray },
  badge: { fontSize: 10, fontWeight: '700', letterSpacing: 1, color: Colors.medGray, backgroundColor: Colors.lightGray, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, overflow: 'hidden' },
  deleteBtn: { borderWidth: 1, borderColor: Colors.error, borderRadius: 4, padding: 14, alignItems: 'center', marginBottom: 16 },
  deleteBtnText: { color: Colors.error, fontSize: 14, fontWeight: '600' },
  ccpaNote: { fontSize: 11, color: Colors.medGray, lineHeight: 16, textAlign: 'center' },
});
