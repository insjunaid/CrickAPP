import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Chip } from '../../src/components/Controls';
import { useLocal } from '../../src/db/client';
import { BackupReminder } from '../../src/components/BackupReminder';
import { Pressable, FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { tokens, type ThemeName } from 'ui';
import { useMessages } from '../../src/i18n';
import { Welcome } from '../../src/components/Welcome';
import { setting, setSetting } from '../../src/db/storage';
import { useTheme } from '../../src/theme/ThemeProvider';

const modes: readonly ThemeName[] = ['dark', 'light', 'sunlight'];

export default function Home() {
  const {
    name,
    theme: { colors, targets },
    setTheme,
  } = useTheme();
  const { repo } = useLocal();
  const en = useMessages();
  const [welcome, showWelcome] = useState(
    () =>
      !setting(repo.db, 'welcomeDone') &&
      !repo.db.all(
        'select id from players union all select id from teams union all select id from matches limit 1',
      ).length,
  );
  const [matches, setMatches] = useState<
    { id: string; title: string; completed_at: number | null }[]
  >([]);
  useFocusEffect(
    useCallback(() => {
      setMatches(
        repo.db.all(
          'select id,title,completed_at from matches where deleted_at is null order by updated_at desc',
        ),
      );
    }, [repo]),
  );
  if (welcome)
    return (
      <Welcome
        finish={(to) => {
          setSetting(repo.db, 'welcomeDone', '1');
          showWelcome(false);
          if (to !== 'home') router.push(to === 'setup' ? '/setup' : '/account');
        }}
      />
    );
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]}>
      <FlatList
        contentContainerStyle={styles.content}
        data={matches}
        keyExtractor={(m) => m.id}
        initialNumToRender={6}
        windowSize={3}
        maxToRenderPerBatch={6}
        renderItem={({ item: m }) => (
          <Chip
            label={(m.completed_at ? 'Result · ' : 'Resume · ') + m.title}
            onPress={() =>
              router.push({
                pathname: m.completed_at ? '/analysis' : '/live',
                params: { id: m.id },
              })
            }
          />
        )}
        ListHeaderComponent={
          <View style={{ gap: space.gap }}>
            <BackupReminder />
            <View style={styles.masthead}>
              <View
                accessible={false}
                style={[styles.crease, { backgroundColor: colors.primary }]}
              />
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
              {!matches.length && (
                <Text style={[styles.empty, { color: colors.textMuted }]}>{en.emptyMatches}</Text>
              )}
              <Chip label={en.startMatch} onPress={() => router.push('/setup')} />
            </View>
          </View>
        }
        ListFooterComponent={
          <View style={{ gap: space.gap }}>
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
                    <Text
                      style={[styles.label, { color: selected ? colors.onPrimary : colors.text }]}
                    >
                      {en.themes[mode]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        }
      />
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
