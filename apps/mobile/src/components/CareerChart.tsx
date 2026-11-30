import { View } from 'react-native';
import { Canvas, Path, Circle, Skia } from '@shopify/react-native-skia';
import { Label, Row } from './Controls';
import { useTheme } from '../theme/ThemeProvider';
export function Distribution({ values }: { values: Record<string, number> }) {
  const {
    theme: { colors },
  } = useTheme();
  const entries = Object.entries(values).filter(([, n]) => n > 0),
    sum = entries.reduce((s, [, n]) => s + n, 0);
  const palette = [colors.primary, colors.textMuted, colors.text, '#ED925C', '#588CCF', '#AC75CA'];
  let angle = -90;
  if (!sum) return <Label muted>No recorded outcomes.</Label>;
  return (
    <Row>
      <Canvas style={{ width: 92, height: 92 }}>
        {entries.map(([k, n], i) => {
          const path = Skia.PathBuilder.Make(),
            arc = (360 * n) / sum;
          path.addArc(Skia.XYWHRect(10, 10, 72, 72), angle, arc);
          angle += arc;
          return (
            <Path
              key={k}
              path={path.detach()}
              color={palette[i % palette.length]!}
              style="stroke"
              strokeWidth={12}
            />
          );
        })}
      </Canvas>
      <View>
        {entries.map(([k, n], i) => (
          <Row key={k}>
            <View
              style={{
                width: 10,
                height: 10,
                borderRadius: 5,
                backgroundColor: palette[i % palette.length]!,
              }}
            />
            <Label>
              {k} · {n}
            </Label>
          </Row>
        ))}
      </View>
    </Row>
  );
}
export function EconomyTrend({ values }: { values: number[] }) {
  const {
    theme: { colors },
  } = useTheme();
  if (!values.length) return <Label muted>No bowling innings.</Label>;
  const max = Math.max(1, ...values),
    path = Skia.PathBuilder.Make();
  const points = values.map((n, i) => ({
    x: 6 + (i * 248) / Math.max(1, values.length - 1),
    y: 64 - (58 * n) / max,
  }));
  points.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
  return (
    <>
      <Canvas style={{ width: 260, height: 72 }}>
        <Path path={path.detach()} color={colors.primary} style="stroke" strokeWidth={2} />
        {points.map((p, i) => (
          <Circle key={i} cx={p.x} cy={p.y} r={3} color={colors.primary} />
        ))}
      </Canvas>
      <Label muted>{values.map((n) => n.toFixed(2)).join(' · ')}</Label>
    </>
  );
}
