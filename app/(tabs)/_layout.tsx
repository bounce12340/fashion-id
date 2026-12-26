import { Redirect, Tabs } from 'expo-router';
import { Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { env } from '@/config/env';
import { useLanguage } from '@/i18n/LanguageProvider';
import { useProfile } from '@/state/ProfileProvider';
import { Colors } from '@/theme/colors';

export default function TabsLayout() {
  const { t } = useLanguage();
  const { status } = useProfile();
  const insets = useSafeAreaInsets();
  // Keeps the labels above the iOS home indicator and Android's navigation buttons.
  const bottomPadding = Math.max(insets.bottom - 6, 10);

  // Opened through a deep link while the profile could not be read: the start screen explains it.
  if (status === 'error') return <Redirect href="/" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: Colors.white,
          borderTopColor: Colors.lightGray,
          borderTopWidth: 1,
          height: 60 + bottomPadding,
          paddingBottom: bottomPadding,
          paddingTop: 10,
        },
        tabBarActiveTintColor: Colors.black,
        tabBarInactiveTintColor: Colors.medGray,
        tabBarLabelStyle: { fontSize: 10, fontWeight: '600', letterSpacing: 1 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t.tab_myId, tabBarIcon: ({ color }) => <TabIcon emoji="✦" color={color} /> }} />
      {/* Not lazy: a try-on left unfinished by the last session continues as soon as the app opens. */}
      <Tabs.Screen name="tryon" options={{ title: t.tab_tryOn, lazy: false, tabBarIcon: ({ color }) => <TabIcon emoji="👗" color={color} /> }} />
      <Tabs.Screen name="size-check" options={{ title: t.tab_size, tabBarIcon: ({ color }) => <TabIcon emoji="📏" color={color} /> }} />
      <Tabs.Screen
        name="outfits"
        options={{ title: t.tab_outfits, href: env.showOutfits ? undefined : null, tabBarIcon: ({ color }) => <TabIcon emoji="✨" color={color} /> }}
      />
    </Tabs>
  );
}

function TabIcon({ emoji, color }: { emoji: string; color: string }) {
  return <Text style={{ fontSize: 18, opacity: color === Colors.black ? 1 : 0.4 }}>{emoji}</Text>;
}
