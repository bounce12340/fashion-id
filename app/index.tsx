import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useProfile } from '@/state/ProfileProvider';
import { Colors } from '@/theme/colors';

export default function Index() {
  const { status, profile } = useProfile();

  if (status === 'loading') {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.ivory }}>
        <ActivityIndicator color={Colors.gold} />
      </View>
    );
  }
  return <Redirect href={profile ? '/(tabs)' : '/(onboarding)/welcome'} />;
}
