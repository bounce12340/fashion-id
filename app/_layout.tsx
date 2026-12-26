import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LanguageProvider } from '@/i18n/LanguageProvider';
import { ProfileProvider } from '@/state/ProfileProvider';

export default function RootLayout() {
  return (
    <LanguageProvider>
      <ProfileProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(onboarding)" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="settings" options={{ presentation: 'modal' }} />
          <Stack.Screen name="edit-profile" options={{ presentation: 'modal' }} />
          <Stack.Screen name="manage-photos" options={{ presentation: 'modal' }} />
          <Stack.Screen name="share-id" options={{ presentation: 'modal' }} />
          <Stack.Screen name="tryon-history" options={{ presentation: 'modal' }} />
          <Stack.Screen name="size-charts" options={{ presentation: 'modal' }} />
        </Stack>
      </ProfileProvider>
    </LanguageProvider>
  );
}
