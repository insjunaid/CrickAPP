import { BackupReminder } from '../../src/components/BackupReminder';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { tokens, type ThemeName } from 'ui';
import { en } from '../../src/i18n/en';
import { useTheme } from '../../src/theme/ThemeProvider';

const modes: readonly ThemeName[] = ['dark', 'light', 'sunlight'];

export default function Home() {
  const {
    name,
    theme: { colors, targets },
    setTheme,
  } = useTheme();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackupReminder />
        <View style={styles.masthead}>
          <View accessible={false} style={[styles.crease, { backgroundColor: colors.primary }]} />
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
            PitchPro
          </Text>
        </View>
        <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>
          {en.matches}
        </Text>
        <View
          style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <Text style={[styles.empty, { color: colors.textMuted }]}>{en.emptyMatches}</Text>
        </View>
        <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>
          {en.appearance}
        </Text>
        <View
          style={styles.modes}
          accessibilityRole="radiogroup"
          accessibilityLabel={en.appearance}
        >
          {modes.map((mode) => {
            const selected = name === mode;
            return (
              <Pressable
                key={mode}
                accessibilityRole="radio"
                accessibilityLabel={en.themes[mode]}
                accessibilityState={{ checked: selected }}
                onPress={() => setTheme(mode)}
                style={({ pressed }) => [
                  styles.mode,
                  {
                    minHeight: targets.control,
                    backgroundColor: selected ? colors.primary : colors.surface,
                    borderColor: selected ? colors.primary : colors.border,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <Text style={[styles.label, { color: selected ? colors.onPrimary : colors.text }]}>
                  {en.themes[mode]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const { space, font, radius } = tokens;
const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space.padding, paddingTop: space.section, gap: space.gap },
  masthead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: space.section },
  crease: { width: space.unit, height: 36, borderRadius: 2 },
  title: { fontFamily: font.scoreBold, fontSize: 48 },
  heading: { fontFamily: font.semibold, fontSize: 20, marginTop: space.padding },
  card: {
    justifyContent: 'center',
    minHeight: 108,
    padding: space.section,
    borderWidth: 1,
    borderRadius: radius.card,
  },
  empty: { fontFamily: font.regular, fontSize: 16 },
  modes: { flexDirection: 'row', flexWrap: 'wrap', gap: space.gap },
  mode: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.padding,
    paddingVertical: space.gap,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  label: { fontFamily: font.medium, fontSize: 16 },
});
