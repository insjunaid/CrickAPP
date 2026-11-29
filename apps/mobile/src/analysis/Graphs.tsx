import { useMemo, useState, useRef } from 'react';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { View } from 'react-native';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import {
  useFont,
  Text as AxisText,
  Canvas,
  Path,
  Skia,
  Circle,
  Line as FieldLine,
  vec,
} from '@shopify/react-native-skia';
import { CartesianChart, Bar, Line } from 'victory-native';
import { analysis, type MatchState } from 'engine';
import { Row, Chip, Label } from '../components/Controls';
import { useTheme } from '../theme/ThemeProvider';
const titles = [
  'Worm',
  'Manhattan',
  'Run rate',
  'Partnerships',
  'Extras',
  'Phases',
  'Wagon wheel',
] as const;
type Point = { x: number; y: number; label: string; wickets?: number };
export function Graphs({
  state,
  index,
  select,
  names,
}: {
  state: MatchState;
  index: number;
  select: (n: number) => void;
  names: Record<string, string>;
}) {
  const model = useMemo(() => analysis(state), [state]),
    {
      theme: { colors },
    } = useTheme();
  const [kind, setKind] = useState<(typeof titles)[number]>('Worm'),
    [width, resize] = useState(280),
    [tip, setTip] = useState(''),
    [batter, pick] = useState('');
  const font = useFont(Inter_400Regular, 11);
  const chartX = useRef<((pixel: number) => number) | undefined>(undefined);
  const press = useRef(0),
    height = 200,
    pad = 12;
  const a = model[index]!,
    inn = state.match.innings[index]!;
  const points: Point[] = useMemo(() => {
    switch (kind) {
      case 'Manhattan':
        return a.manhattan.map((d) => ({
          x: d.over + 1,
          y: d.runs,
          wickets: d.wickets,
          label: 'Over ' + (d.over + 1) + ' · ' + d.runs + ' runs · ' + d.wickets + ' wickets',
        }));
      case 'Run rate':
        return a.worm.flatMap((p) =>
          p.rate === null
            ? []
            : [
                {
                  x: p.balls,
                  y: p.rate,
                  label: p.balls + ' legal balls · ' + p.rate.toFixed(2) + ' runs/over',
                },
              ],
        );
      case 'Partnerships':
        return a.partnerships.map((p, n) => ({
          x: n + 1,
          y: p.runs,
          label: p.batters.map((b) => names[b]).join(' & ') + ' · ' + p.runs + ' (' + p.balls + ')',
        }));
      case 'Extras':
        return Object.entries(a.extras).map(([k, y], n) => ({
          x: n + 1,
          y,
          label:
            ({ w: 'Wides', nb: 'No-balls', b: 'Byes', lb: 'Leg byes', pen: 'Penalties' }[k] ?? k) +
            ' · ' +
            y,
        }));
      case 'Phases':
        return Object.entries(a.phases).map(([k, y], n) => ({
          x: n + 1,
          y,
          label: k + ' · ' + y + ' runs',
        }));
      default:
        return [];
    }
  }, [a, kind, names]);
  const pairStart = index - (index % 2),
    pair = model.slice(pairStart, pairStart + 2);
  const worms = useMemo(() => {
    const list = model.slice(pairStart, pairStart + 2);
    const maxBall = Math.max(1, ...list.map((j) => j.worm.at(-1)?.balls ?? 0)),
      maxRun = Math.max(1, ...list.flatMap((j) => j.worm.map((p) => p.runs)));
    return list.map((j) => {
      const path = Skia.PathBuilder.Make();
      path.moveTo(pad, height - pad);
      for (const p of j.worm)
        path.lineTo(
          pad + ((width - 2 * pad) * p.balls) / maxBall,
          height - pad - ((height - 2 * pad) * p.runs) / maxRun,
        );
      return { path: path.detach(), maxBall, maxRun };
    });
  }, [model, pairStart, width]);
  const shots = a.wagon.filter((p) => !batter || p.batter === batter),
    radius = Math.min(width, height) / 2 - pad;
  const maxY = Math.max(1, ...points.map((p) => p.y));
  return (
    <>
      <Row>
        {titles.map((t) => (
          <Chip
            key={t}
            label={t}
            selected={kind === t}
            onPress={() => {
              setKind(t);
              setTip('');
            }}
          />
        ))}
      </Row>
      <Label title>{kind}</Label>
      {kind === 'Wagon wheel' && (
        <Row>
          {['', ...new Set(a.wagon.map((p) => p.batter))].map((id) => (
            <Chip
              key={id}
              label={id ? (names[id] ?? id) : 'All batters'}
              selected={id === batter}
              onPress={() => {
                pick(id);
                setTip('');
              }}
            />
          ))}
        </Row>
      )}
      <View
        style={{ height, backgroundColor: colors.surface, borderRadius: 16, overflow: 'hidden' }}
        onLayout={(e) => resize(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => {
          press.current = e.nativeEvent.pageX;
        }}
        onResponderRelease={(e) => {
          const delta = e.nativeEvent.pageX - press.current;
          if (Math.abs(delta) > 45) {
            select(Math.max(0, Math.min(model.length - 1, index + (delta < 0 ? 1 : -1))));
            setTip('');
            pick('');
            return;
          }
          const frac = Math.max(
            0,
            Math.min(1, (e.nativeEvent.locationX - pad) / (width - 2 * pad)),
          );
          if (kind === 'Worm') {
            const ball = Math.round(frac * worms[0]!.maxBall);
            setTip(
              ball +
                ' legal balls · ' +
                pair
                  .map((j, n) => {
                    const p = [...j.worm].reverse().find((p) => p.balls <= ball);
                    return names[state.match.innings[pairStart + n]!.teamId] + ' ' + (p?.runs ?? 0);
                  })
                  .join(' / '),
            );
          } else if (kind === 'Wagon wheel') {
            const x = (e.nativeEvent.locationX - width / 2) / (2 * radius) + 0.5,
              y = (e.nativeEvent.locationY - height / 2) / (2 * radius) + 0.5;
            const nearest = [...shots].sort(
              (p, q) => Math.hypot(x - p.x, y - p.y) - Math.hypot(x - q.x, y - q.y),
            )[0];
            if (nearest) setTip(names[nearest.batter] + ' · ' + nearest.runs + ' runs');
          } else if (points.length) {
            const target =
              chartX.current?.(e.nativeEvent.locationX) ??
              points[0]!.x + frac * (points.at(-1)!.x - points[0]!.x);
            setTip(
              points.reduce((p, q) => (Math.abs(q.x - target) <= Math.abs(p.x - target) ? q : p))
                .label,
            );
          }
        }}
      >
        <Animated.View
          key={kind + index}
          entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)}
          pointerEvents="none"
          style={{ flex: 1 }}
        >
          {kind === 'Worm' ? (
            <Canvas style={{ flex: 1 }}>
              {worms[0] && (
                <>
                  <FieldLine
                    p1={vec(pad, height - pad)}
                    p2={vec(width - pad, height - pad)}
                    color={colors.border}
                  />
                  <AxisText
                    font={font}
                    x={pad}
                    y={pad + 2}
                    text={String(worms[0].maxRun) + ' runs'}
                    color={colors.textMuted}
                  />
                  <AxisText
                    font={font}
                    x={width - 76}
                    y={height - 1}
                    text={String(worms[0].maxBall) + ' balls'}
                    color={colors.textMuted}
                  />
                </>
              )}
              {worms.map((j, n) => (
                <Path
                  key={n}
                  path={j.path}
                  style="stroke"
                  strokeWidth={3}
                  color={n ? colors.four : colors.primary}
                />
              ))}
            </Canvas>
          ) : kind === 'Wagon wheel' ? (
            <Canvas style={{ flex: 1 }}>
              <Circle
                cx={width / 2}
                cy={height / 2}
                r={radius}
                color={colors.border}
                style="stroke"
                strokeWidth={2}
              />
              {shots.map((p, n) => (
                <FieldLine
                  key={n}
                  p1={vec(width / 2, height / 2)}
                  p2={vec(
                    width / 2 + (p.x - 0.5) * radius * 2,
                    height / 2 + (p.y - 0.5) * radius * 2,
                  )}
                  color={p.runs === 6 ? colors.six : p.runs === 4 ? colors.four : colors.primary}
                  strokeWidth={2}
                />
              ))}
            </Canvas>
          ) : (
            points.length > 0 && (
              <CartesianChart
                axisOptions={{
                  font,
                  labelColor: colors.textMuted,
                  lineColor: colors.border,
                  tickCount: { x: Math.min(points.length, 5), y: 4 },
                }}
                onScaleChange={(xScale) => {
                  chartX.current = (pixel) => xScale.invert(pixel);
                }}
                data={points}
                xKey="x"
                yKeys={['y']}
                padding={pad}
                domainPadding={{ left: 12, right: 12 }}
                domain={{ y: [0, maxY * 1.15] }}
              >
                {({ points: series, chartBounds }) => (
                  <>
                    {kind === 'Run rate' ? (
                      <Line points={series.y} color={colors.primary} strokeWidth={3} />
                    ) : (
                      <Bar
                        points={series.y}
                        chartBounds={chartBounds}
                        color={colors.primary}
                        innerPadding={0.18}
                      />
                    )}
                    {kind === 'Manhattan' &&
                      series.y.map((p, n) =>
                        Array.from({ length: points[n]?.wickets ?? 0 }, (_, j) => (
                          <Circle
                            key={n + '-' + j}
                            cx={p.x}
                            cy={(p.y ?? 0) - 4 - j * 6}
                            r={2.5}
                            color={colors.wicket}
                          />
                        )),
                      )}
                  </>
                )}
              </CartesianChart>
            )
          )}
        </Animated.View>
      </View>
      {kind === 'Worm' ? (
        <>
          <Row>
            {pair.map((_, n) => (
              <Row key={n}>
                <View
                  style={{
                    height: 3,
                    width: 18,
                    backgroundColor: n ? colors.four : colors.primary,
                  }}
                />
                <Label>{names[state.match.innings[pairStart + n]!.teamId]}</Label>
              </Row>
            ))}
          </Row>
          <Label muted>Runs by legal ball</Label>
        </>
      ) : kind === 'Wagon wheel' ? (
        <Label>
          {shots.length
            ? shots.length + ' recorded shots'
            : 'No shot locations recorded for this innings.'}
        </Label>
      ) : (
        <Label>
          {points.length
            ? kind === 'Manhattan'
              ? 'Runs by over · dots mark wickets'
              : kind === 'Run rate'
                ? 'Runs per over by legal ball'
                : points.map((p) => p.label).join('  ·  ')
            : 'No deliveries recorded.'}
        </Label>
      )}
      {kind === 'Wagon wheel' &&
        a.battingRates
          .filter((p) => !batter || p.id === batter)
          .map((p) => (
            <Label key={p.id}>
              {names[p.id]} · Dots {p.dotPercent?.toFixed(1) ?? '—'}% · Boundary runs{' '}
              {p.boundaryPercent?.toFixed(1) ?? '—'}%
            </Label>
          ))}
      {!!tip && <Label>{tip}</Label>}
      <Label muted>{names[inn.teamId]} · Tap for details or swipe to change innings</Label>
    </>
  );
}
