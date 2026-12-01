import { Tabs } from 'expo-router';
import { useTheme } from '../../src/theme/ThemeProvider';
export default function TabLayout() {
  const {
    theme: { colors },
  } = useTheme();
  return (
    <Tabs
      detachInactiveScreens={false}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarLabelStyle: { fontSize: 14 },
        tabBarShowLabel: true,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: () => null }} />
      <Tabs.Screen name="tournaments" options={{ title: 'Tournaments', tabBarIcon: () => null }} />
      <Tabs.Screen name="squad" options={{ title: 'Squad', tabBarIcon: () => null }} />
      <Tabs.Screen
        name="career"
        listeners={{
          tabPress: () => {
            if (process.env.EXPO_PUBLIC_CAREER_TIMING === '1') performance.mark('career-tab-press');
          },
        }}
        options={{ title: 'Career', lazy: false, tabBarIcon: () => null }}
      />
      <Tabs.Screen name="backup" options={{ title: 'Backup', tabBarIcon: () => null }} />
    </Tabs>
  );
}
