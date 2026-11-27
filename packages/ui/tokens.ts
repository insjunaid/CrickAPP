export type ThemeName = 'dark' | 'light' | 'sunlight';

const dark = {
  bg: '#0A0E13',
  surface: '#121820',
  surfaceRaised: '#1A222D',
  border: '#25303D',
  text: '#F2F5F8',
  textMuted: '#8A97A6',
  primary: '#C8F31D',
  onPrimary: '#0A0E13',
  four: '#3B82F6',
  six: '#F5B700',
  wicket: '#F04452',
  extra: '#F59E0B',
  dot: '#5B6775',
  success: '#22C55E',
};

const light: typeof dark = {
  ...dark,
  bg: '#F6F8FA',
  surface: '#FFFFFF',
  surfaceRaised: '#E9EEF2',
  border: '#CAD2DB',
  text: '#0A0E13',
  textMuted: '#465564',
  primary: '#5E7F00',
  onPrimary: '#FFFFFF',
  four: '#1E50A8',
  six: '#785300',
  wicket: '#AB2036',
  extra: '#854500',
  dot: '#53606D',
  success: '#146337',
};

const sunlight: typeof dark = {
  bg: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceRaised: '#FFFFFF',
  border: '#000000',
  text: '#000000',
  textMuted: '#000000',
  primary: '#000000',
  onPrimary: '#FFFFFF',
  four: '#003E85',
  six: '#573800',
  wicket: '#85001A',
  extra: '#623400',
  dot: '#000000',
  success: '#004925',
};

export const tokens = {
  space: { unit: 4, gap: 8, padding: 16, section: 24 },
  radius: { card: 16, sheet: 24, pill: 999 },
  typeScale: [12, 14, 16, 20, 24, 32, 48, 72],
  font: {
    regular: 'Inter_400Regular',
    medium: 'Inter_500Medium',
    semibold: 'Inter_600SemiBold',
    bold: 'Inter_700Bold',
    score: 'BarlowCondensed_600SemiBold',
    scoreBold: 'BarlowCondensed_700Bold',
  },
  motion: { durationMs: 200, easing: 'ease-out', sheet: 'spring' },
  haptics: {
    run: 'light',
    boundary: 'medium',
    wicket: 'heavy',
    won: 'success',
    picker: 'selection',
  },
} as const;

const standardTargets = { control: 48, scoring: 64 };
export const themes = {
  dark: { colors: dark, targets: standardTargets },
  light: { colors: light, targets: standardTargets },
  sunlight: {
    colors: sunlight,
    targets: {
      control: Math.ceil(standardTargets.control * 1.15),
      scoring: Math.ceil(standardTargets.scoring * 1.15),
    },
  },
} satisfies Record<ThemeName, { colors: typeof dark; targets: typeof standardTargets }>;
