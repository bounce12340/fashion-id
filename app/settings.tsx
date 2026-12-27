import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { env } from '@/config/env';
import { serializeProfileForExport } from '@/domain/profile';
import { useLanguage } from '@/i18n/LanguageProvider';
import { unitLabel } from '@/i18n/format';
import { LANGUAGE_NAMES } from '@/i18n/translations';
import type { Language } from '@/i18n/translations';
import { copyText, openExternalUrl, shareText } from '@/services/device';
import { hasTryOnConsent, revokeTryOnConsent } from '@/services/storage';
import { useProfile } from '@/state/ProfileProvider';
import { Colors } from '@/theme/colors';
import { ModalScreen } from '@/ui/ModalScreen';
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
      Alert.alert(t.settings_languageNotSaved);
    }
  }

  function handleConsent() {
    Alert.alert(t.settings_consentRevokeTitle, t.settings_consentRevokeMsg, [
      { text: t.common_cancel, style: 'cancel' },
      {
        text: t.settings_consentRevoke,
        style: 'destructive',
        onPress: async () => {
          try {
            await revokeTryOnConsent();
            setConsent(false);
          } catch {
            Alert.alert(t.common_error);
          }
        },
      },
    ]);
  }

  async function handleOpenLink(url: string) {
    if (!(await openExternalUrl(url))) Alert.alert(t.common_linkFailed);
  }

  const { privacyPolicyUrl, termsUrl } = env;

  return (
    <ModalScreen title={t.settings_preferences} onClose={() => router.back()}>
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
          <SettingsRow label={t.history_label} onPress={() => router.push('/tryon-history')} />
          <SettingsRow label={t.charts_label} onPress={() => router.push('/size-charts')} />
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
        </View>

        <Text style={styles.sectionLabel}>{t.settings_about}</Text>
        <View style={styles.section}>
          {privacyPolicyUrl ? <SettingsRow label={t.settings_privacy} onPress={() => handleOpenLink(privacyPolicyUrl)} /> : null}
          {termsUrl ? <SettingsRow label={t.settings_terms} onPress={() => handleOpenLink(termsUrl)} /> : null}
          <SettingsRow label={t.settings_version} value={appConfig.expo.version} />
        </View>

        <TouchableOpacity style={styles.deleteBtn} onPress={handleDeleteAccount} accessibilityRole="button">
          <Text style={styles.deleteBtnText}>{t.settings_deleteAccount}</Text>
        </TouchableOpacity>

        <Text style={styles.dataNote}>{t.settings_dataNote}</Text>
      </ScrollView>
    </ModalScreen>
  );
}

/** Tappable row with a chevron, or a read-only row without `onPress`. */
function SettingsRow({ label, value, onPress }: { label: string; value?: string; onPress?: () => void }) {
  const content = (
    <>
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.rowRight}>
        {value ? <Text style={styles.rowValue}>{value}</Text> : null}
        {onPress ? <Text style={styles.rowArrow}>›</Text> : null}
      </View>
    </>
  );
  if (!onPress) return <View style={styles.row}>{content}</View>;
  return <TouchableOpacity style={styles.row} onPress={onPress} accessibilityRole="button">{content}</TouchableOpacity>;
}

const styles = StyleSheet.create({
  scroll: { padding: 20, paddingTop: 4, paddingBottom: 48 },
  idBadge: { backgroundColor: Colors.black, borderRadius: 8, padding: 20, marginBottom: 28, alignItems: 'center' },
  idLabel: { fontSize: 10, letterSpacing: 3, color: Colors.gold, fontWeight: '700', marginBottom: 8 },
  idCode: { fontSize: 22, fontWeight: '600', color: Colors.white, letterSpacing: 3, marginBottom: 12 },
  copyBtn: { color: Colors.mutedOnBlack, fontSize: 13 },
  sectionLabel: { fontSize: 10, letterSpacing: 3, fontWeight: '700', color: Colors.medGray, marginBottom: 8 },
  section: { backgroundColor: Colors.white, borderRadius: 8, overflow: 'hidden', marginBottom: 24 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14, borderBottomWidth: 1, borderBottomColor: Colors.lightGray },
  rowLabel: { flexShrink: 1, fontSize: 14, color: Colors.black },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowValue: { fontSize: 13, color: Colors.medGray },
  rowArrow: { fontSize: 18, color: Colors.medGray },
  deleteBtn: { borderWidth: 1, borderColor: Colors.error, borderRadius: 4, padding: 14, alignItems: 'center', marginBottom: 16 },
  deleteBtnText: { color: Colors.error, fontSize: 14, fontWeight: '600' },
  dataNote: { fontSize: 11, color: Colors.medGray, lineHeight: 16, textAlign: 'center' },
});
