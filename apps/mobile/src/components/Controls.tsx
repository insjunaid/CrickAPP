import BottomSheet, { BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { type PropsWithChildren, useState } from 'react';
import { Text, View, Pressable, TextInput, Image, ScrollView, Modal } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { tokens } from 'ui';
import { useTheme } from '../theme/ThemeProvider';
export function Label({
  children,
  title = false,
  muted = false,
  singleLine = false,
}: PropsWithChildren<{ title?: boolean; muted?: boolean; singleLine?: boolean }>) {
  const {
    theme: { colors },
  } = useTheme();
  return (
    <Text
      numberOfLines={singleLine ? 1 : undefined}
      ellipsizeMode="tail"
      accessibilityRole={title ? 'header' : undefined}
      style={{
        color: muted ? colors.textMuted : colors.text,
        fontFamily: title ? tokens.font.scoreBold : tokens.font.regular,
        fontSize: title ? 32 : 16,
      }}
    >
      {children}
    </Text>
  );
}
export function Chip({
  label,
  onPress,
  accessibilityLabel,
  onLongPress,
  selected = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  accessibilityLabel?: string;
  onLongPress?: () => void;
  selected?: boolean;
  disabled?: boolean;
}) {
  const {
    theme: { colors, targets },
  } = useTheme();
  return (
    <Pressable
      accessible
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => ({
        justifyContent: 'center',
        alignItems: 'center',
        minHeight: targets.control,
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderRadius: 24,
        borderWidth: 1,
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primary : colors.surface,
        opacity: pressed || disabled ? 0.65 : 1,
      })}
    >
      <Text
        style={{ color: selected ? colors.onPrimary : colors.text, fontFamily: tokens.font.medium }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
export function Row({ children }: PropsWithChildren) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
      {children}
    </View>
  );
}
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <Row>
      {options.map((o) => (
        <Chip key={o} label={o} selected={o === value} onPress={() => onChange(o)} />
      ))}
    </Row>
  );
}
export function Field({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
  placeholder?: string;
}) {
  const {
    theme: { colors, targets },
  } = useTheme();
  return (
    <View style={{ gap: 4 }}>
      <Label muted>{label}</Label>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder ?? ''}
        placeholderTextColor={colors.textMuted}
        style={{
          fontFamily: tokens.font.regular,
          color: colors.text,
          backgroundColor: colors.surfaceRaised,
          borderColor: colors.border,
          borderWidth: 1,
          borderRadius: 12,
          minHeight: targets.control,
          paddingHorizontal: 12,
        }}
      />
    </View>
  );
}
export function Page({ children }: PropsWithChildren) {
  const {
    theme: { colors },
  } = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }}
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}
export function ChartCard({ title, children }: PropsWithChildren<{ title: string }>) {
  const {
    theme: { colors },
  } = useTheme();
  return (
    <View
      style={{
        padding: 16,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
        gap: 8,
      }}
    >
      <Label title>{title}</Label>
      {children}
    </View>
  );
}
export function PlayerAvatar({
  name,
  color,
  photo,
}: {
  name: string;
  color: string;
  photo?: string | null;
}) {
  return photo ? (
    <Image
      accessibilityLabel={name}
      source={{ uri: photo }}
      style={{ width: 48, height: 48, borderRadius: 24 }}
    />
  ) : (
    <View
      style={{
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        style={{
          fontFamily: tokens.font.bold,
          color: '#FFF',
          backgroundColor: '#17202B',
          borderRadius: 4,
          paddingHorizontal: 3,
        }}
      >
        {name
          .split(/\s+/)
          .slice(0, 2)
          .map((s) => s[0])
          .join('')
          .toUpperCase()}
      </Text>
    </View>
  );
}
export function EmptyState({
  text,
  action,
  onPress,
}: {
  text: string;
  action: string;
  onPress: () => void;
}) {
  return (
    <View style={{ gap: 8 }}>
      <Label muted>{text}</Label>
      <Chip label={action} onPress={onPress} />
    </View>
  );
}
export function Toast({
  message,
  action,
  onPress,
}: {
  message: string;
  action?: string;
  onPress?: () => void;
}) {
  return (
    <View accessibilityLiveRegion="polite">
      <Label>{message}</Label>
      {action && onPress && <Chip label={action} onPress={onPress} />}
    </View>
  );
}
export function Skeleton() {
  const {
    theme: { colors },
  } = useTheme();
  return (
    <View
      accessibilityLabel="Loading"
      style={{ height: 64, borderRadius: 16, backgroundColor: colors.surfaceRaised }}
    />
  );
}
export function Sheet({
  visible,
  title,
  onClose,
  children,
}: PropsWithChildren<{ visible: boolean; title: string; onClose: () => void }>) {
  const {
    theme: { colors },
  } = useTheme();
  return (
    <Modal visible={visible} transparent onRequestClose={onClose} animationType="none">
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' }}>
        <BottomSheet
          index={0}
          snapPoints={['92%']}
          enableDynamicSizing={false}
          enablePanDownToClose
          onClose={onClose}
          backgroundStyle={{ backgroundColor: colors.surface }}
          handleIndicatorStyle={{ backgroundColor: colors.textMuted }}
        >
          <BottomSheetScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }}
          >
            <Label title>{title}</Label>
            {children}
            <Chip label="Close" onPress={onClose} />
          </BottomSheetScrollView>
        </BottomSheet>
      </GestureHandlerRootView>
    </Modal>
  );
}
export function PlayerPicker({
  players,
  recent = [],
  onPick,
  onAdd,
}: {
  players: readonly { id: string; name: string }[];
  recent?: string[];
  onPick: (id: string) => void;
  onAdd: (name: string) => void;
}) {
  const [q, setQ] = useState('');
  const list = players
    .filter((p) => p.name.toLowerCase().includes(q.toLowerCase()))
    .sort(
      (a, b) =>
        Number(recent.includes(b.id)) - Number(recent.includes(a.id)) ||
        a.name.localeCompare(b.name),
    );
  return (
    <View style={{ gap: 8 }}>
      <Field label="Find player" value={q} onChange={setQ} />
      {list.map((p) => (
        <Chip key={p.id} label={p.name} onPress={() => onPick(p.id)} />
      ))}
      <Chip label="Add player" onPress={() => onAdd(q.trim())} />
    </View>
  );
}
