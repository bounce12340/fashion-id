import { Stack } from 'expo-router';
import { OnboardingDraftProvider } from '@/state/OnboardingDraft';
import { Colors } from '@/theme/colors';

export default function OnboardingLayout() {
  return (
    <OnboardingDraftProvider>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: Colors.ivory },
        }}
      />
    </OnboardingDraftProvider>
  );
}
