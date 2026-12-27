import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLanguage } from '@/i18n/LanguageProvider';
import { Colors } from '@/theme/colors';
import { LanguageChips } from '@/ui/LanguageChips';
import { WelcomeHero } from '@/ui/WelcomeHero';

export default function WelcomeScreen() {
  const { t } = useLanguage();
  const { height } = useWindowDimensions();
  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <WelcomeHero height={height * 0.42} />
        <View style={styles.content}>
          <LanguageChips />
          <View style={styles.texts}>
            <Text style={styles.brand}>FASHION ID</Text>
            <Text style={styles.tagline}>{t.welcome_tagline}</Text>
            <Text style={styles.subtitle}>{t.welcome_subtitle}</Text>
          </View>
          <TouchableOpacity style={styles.button} onPress={() => router.push('/(onboarding)/measurements')} accessibilityRole="button">
            <Text style={styles.buttonText}>{t.welcome_button}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.ivory },
  scroll: { flexGrow: 1 },
  content: { flex: 1, paddingHorizontal: 28, paddingTop: 20, paddingBottom: 16, justifyContent: 'space-between' },
  texts: { marginTop: 20 },
  brand: { fontSize: 12, fontWeight: '700', letterSpacing: 4, color: Colors.goldText },
  tagline: { fontSize: 32, fontWeight: '300', color: Colors.black, lineHeight: 40, marginTop: 8 },
  subtitle: { fontSize: 15, color: Colors.medGray, lineHeight: 22, marginTop: 8 },
  button: { backgroundColor: Colors.black, borderRadius: 2, paddingVertical: 16, alignItems: 'center', marginTop: 24 },
  buttonText: { color: Colors.white, fontSize: 14, fontWeight: '600', letterSpacing: 1 },
});
