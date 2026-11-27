import { expect, it } from 'vitest';
import { themes } from '../tokens.ts';

function luminance(hex: string): number {
  const linear = (start: number) => {
    const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return linear(1) * 0.2126 + linear(3) * 0.7152 + linear(5) * 0.0722;
}

function contrast(first: string, second: string): number {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

it('keeps scoring targets at least 64 dp and enlarges sunlight controls by 15%', () => {
  for (const theme of Object.values(themes)) {
    expect(theme.targets.scoring).toBeGreaterThanOrEqual(64);
    expect(theme.targets.control).toBeGreaterThanOrEqual(48);
  }
  expect(themes.sunlight.targets.scoring).toBeGreaterThanOrEqual(64 * 1.15);
  expect(themes.sunlight.targets.control).toBeGreaterThanOrEqual(48 * 1.15);
});

it('keeps sunlight text and scoring colors at 7:1 contrast', () => {
  const c = themes.sunlight.colors;
  for (const surface of [c.bg, c.surface, c.surfaceRaised]) {
    for (const ink of [
      c.text,
      c.textMuted,
      c.primary,
      c.four,
      c.six,
      c.wicket,
      c.extra,
      c.dot,
      c.success,
    ]) {
      expect(contrast(surface, ink)).toBeGreaterThanOrEqual(7);
    }
  }
  expect(contrast(c.primary, c.onPrimary)).toBeGreaterThanOrEqual(7);
});
