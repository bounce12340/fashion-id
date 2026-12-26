import { Redirect } from 'expo-router';
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLanguage } from '@/i18n/LanguageProvider';
import { useProfile } from '@/state/ProfileProvider';
import { Colors } from '@/theme/colors';

export default function Index() {
  const { t } = useLanguage();
  const { status, profile, reload, deleteAccount } = useProfile();

  if (status === 'loading') {
    return (
      <View style={styles.container}>
        <ActivityIndicator color={Colors.gold} />
      </View>
    );
  }

  if (status === 'error') {
    const handleStartOver = () =>
      Alert.alert(t.load_startOver, t.settings_deleteMessage, [
        { text: t.common_cancel, style: 'cancel' },
        {
          text: t.common_delete,
          style: 'destructive',
          onPress: () => deleteAccount().catch(() => Alert.alert(t.common_error)),
        },
      ]);
    return (
      <View style={styles.container}>
        <Text style={styles.title}>{t.load_errorTitle}</Text>
        <Text style={styles.body}>{t.load_errorMsg}</Text>
        <TouchableOpacity style={styles.retryBtn} onPress={reload} accessibilityRole="button">
          <Text style={styles.retryText}>{t.common_retry}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.startOverBtn} onPress={handleStartOver} accessibilityRole="button">
          <Text style={styles.startOverText}>{t.load_startOver}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return <Redirect href={profile ? '/(tabs)' : '/(onboarding)/welcome'} />;
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 28, backgroundColor: Colors.ivory },
  title: { fontSize: 22, fontWeight: '300', color: Colors.black, textAlign: 'center', marginBottom: 12 },
  body: { fontSize: 14, color: Colors.medGray, lineHeight: 21, textAlign: 'center', marginBottom: 28 },
  retryBtn: { alignSelf: 'stretch', backgroundColor: Colors.black, padding: 16, borderRadius: 2, alignItems: 'center' },
  retryText: { color: Colors.white, fontSize: 14, fontWeight: '600', letterSpacing: 1 },
  startOverBtn: { padding: 16, alignItems: 'center' },
  startOverText: { color: Colors.error, fontSize: 13 },
});
