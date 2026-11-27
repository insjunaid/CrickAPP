import { Tabs } from 'expo-router';
import { useTheme } from '../../src/theme/ThemeProvider';
export default function TabLayout() {
  const {
    theme: { colors },
  } = useTheme();
  return (
    <Tabs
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
      <Tabs.Screen name="squad" options={{ title: 'Squad', tabBarIcon: () => null }} />
      <Tabs.Screen name="backup" options={{ title: 'Backup', tabBarIcon: () => null }} />
    </Tabs>
  );
}
