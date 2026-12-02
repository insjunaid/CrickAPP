import { Text, View, Pressable } from 'react-native';
import Animated, { FadeIn, FadeInDown, ReduceMotion } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { tokens } from 'ui';
import { useTheme } from '../theme/ThemeProvider';
import { Chip, Label, Row } from './Controls';
export function ScoreHeader({
  team,
  score,
  overs,
  onUndo,
}: {
  team: string;
  score: string;
  overs: string;
  onUndo: () => void;
}) {
  const {
    theme: { colors },
  } = useTheme();
  return (
    <View
      style={{
        borderBottomWidth: 1,
        borderColor: colors.border,
        paddingVertical: 8,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      <View style={{ flexShrink: 1 }}>
        <Label muted singleLine>
          {team}
        </Label>
        <Animated.Text
          key={score + ' ' + overs}
          entering={FadeInDown.duration(160).reduceMotion(ReduceMotion.System)}
          accessibilityRole="header"
          style={{ color: colors.text, fontFamily: tokens.font.scoreBold, fontSize: 48 }}
        >
          {score} ({overs})
        </Animated.Text>
      </View>
      <Chip label="Undo" onPress={onUndo} />
    </View>
  );
}
export function BallButton({
  label,
  onPress,
  boundary = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  boundary?: boolean;
  disabled?: boolean;
}) {
  const {
    theme: { colors, targets },
  } = useTheme();
  return (
    <Pressable
      testID={'score-run-' + label}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => {
        void Haptics.impactAsync(
          boundary ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light,
        );
        onPress();
      }}
      style={({ pressed }) => ({
        flex: 1,
        opacity: pressed ? 0.72 : 1,
        borderWidth: 1,
        borderColor: label === '6' ? colors.six : label === '4' ? colors.four : colors.border,
        minHeight: targets.scoring,
        minWidth: targets.scoring,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surfaceRaised,
      })}
    >
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={{ fontFamily: tokens.font.scoreBold, fontSize: 32, color: colors.text }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
export const ModifierChip = Chip;
export function OverStrip({
  balls,
}: {
  balls: readonly {
    id: string;
    label: string;
    tone: 'four' | 'six' | 'wicket' | 'extra' | 'text';
  }[];
}) {
  const {
    theme: { colors },
  } = useTheme();
  return (
    <Row>
      {balls.map((b) => (
        <Animated.Text
          key={b.id}
          entering={FadeIn.duration(200).reduceMotion(ReduceMotion.System)}
          style={{ color: colors[b.tone], fontFamily: tokens.font.bold }}
        >
          {b.label}
        </Animated.Text>
      ))}
    </Row>
  );
}
export function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <View>
      <Label muted>{label}</Label>
      <Label title>{value}</Label>
    </View>
  );
}
export function BatterCard({
  name,
  figures,
  onSwap,
}: {
  name: string;
  figures: string;
  onSwap: () => void;
}) {
  return (
    <Row>
      <StatTile label={name} value={figures} />
      <Chip label="Swap strike" onPress={onSwap} />
    </Row>
  );
}
export function BowlerCard({ name, figures }: { name: string; figures: string }) {
  return <StatTile label={name} value={figures} />;
}
