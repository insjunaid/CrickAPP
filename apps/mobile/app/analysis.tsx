import { useMemo, useState } from 'react';
import { View, ScrollView, Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { analysis, commentary, result, type MatchState } from 'engine';
import type { AwardCode } from 'shared';
import { tokens } from 'ui';
import { useLocal } from '../src/db/client';
import { loadMatch, appendCommands } from '../src/db/matches';
import { Page, Label, Row, Chip, Sheet, ChartCard } from '../src/components/Controls';
import { useTheme } from '../src/theme/ThemeProvider';
import { awardLabels, reportFor, type Table } from '../src/analysis/report';
import { Graphs } from '../src/analysis/Graphs';
import { ShareCard } from '../src/analysis/ShareCard';

const tabs = ['Summary', 'Scorecard', 'Overs', 'Graphs', 'Awards'] as const;
type Tab = (typeof tabs)[number];
function Figures({ table }: { table: Table }) {
  const {
    theme: { colors },
  } = useTheme();
  if (!table.rows.length) return <Label muted>{table.title} · None</Label>;
  return (
    <>
      <Label title>{table.title}</Label>
      <ScrollView horizontal>
        <View>
          {[table.columns, ...table.rows].map((row, r) => (
            <View
              key={r}
              style={{
                flexDirection: 'row',
                paddingVertical: 8,
                borderBottomWidth: 1,
                borderColor: colors.border,
                backgroundColor: r === 0 ? colors.surface : 'transparent',
              }}
            >
              {row.map((v, c) => (
                <Text
                  key={c}
                  style={{
                    width: c === 0 && table.title !== 'Extras' ? 155 : 60,
                    paddingHorizontal: 4,
                    textAlign: c ? 'right' : 'left',
                    fontFamily: r === 0 ? tokens.font.bold : tokens.font.regular,
                    color: r === 0 ? colors.textMuted : colors.text,
                  }}
                >
                  {v}
                </Text>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </>
  );
}
export default function MatchAnalysis() {
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>(),
    { repo } = useLocal();
  const loaded = useMemo(() => {
    try {
      return loadMatch(repo, id);
    } catch (e) {
      return String(e);
    }
  }, [repo, id]);
  return typeof loaded === 'string' ? (
    <Page>
      <Label>{loaded}</Label>
      <Chip label="Home" onPress={() => router.replace('/')} />
    </Page>
  ) : (
    <Detail
      key={id}
      initial={loaded}
      startTab={tabs.find((t) => t === tab) ?? 'Summary'}
      startShare={tab === 'Share'}
    />
  );
}
function Detail({
  initial,
  startTab,
  startShare,
}: {
  initial: MatchState;
  startTab: Tab;
  startShare: boolean;
}) {
  const { repo } = useLocal(),
    [state, setState] = useState(initial),
    [tab, setTab] = useState<Tab>(startTab),
    [index, select] = useState(0),
    [over, expand] = useState<number | null>(0),
    [share, sharing] = useState(startShare),
    [editing, edit] = useState<AwardCode | null>(null),
    [error, setError] = useState('');
  const names = useMemo(
    () =>
      Object.fromEntries(
        repo.db
          .all<{ id: string; name: string }>(
            'select id,name from players union all select id,name from teams',
          )
          .map((p) => [p.id, p.name]),
      ),
    [repo],
  );
  const report = useMemo(() => reportFor(state, names), [state, names]),
    lines = useMemo(() => commentary(state, names), [state, names]),
    graphs = useMemo(() => analysis(state), [state]);
  const inn = report.innings[index],
    stats = graphs[index],
    winner = report.honors.breakdown.find((p) => p.id === report.honors.winners.POTM);
  const participants = [
    ...new Set([
      ...state.match.config.teams.flatMap((t) => t.squad.map((p) => p.playerId)),
      ...state.match.subs.map((s) => s.playerId),
    ]),
  ];
  function changeInnings(n: number) {
    select(n);
    expand(0);
  }
  function override(id: string, partnership?: { innings: number; stand: number }) {
    if (!editing) return;
    try {
      setState(
        appendCommands(repo, state, [
          {
            type: 'AWARD_OVERRIDE',
            payload: { award: editing, playerId: id, ...(partnership ? { partnership } : {}) },
          },
        ]),
      );
      edit(null);
      setError('');
    } catch (e) {
      setError(String(e));
    }
  }
  return (
    <Page>
      <Row>
        <Chip label="Home" onPress={() => router.replace('/')} />
        <Chip
          label="Scoring"
          onPress={() =>
            router.replace({ pathname: '/live', params: { id: state.match.config.matchId } })
          }
        />
        <Chip label="Share match" onPress={() => sharing(true)} />
      </Row>
      <Label title>{report.title}</Label>
      <Label>{report.result}</Label>
      <Row>
        {tabs.map((t) => (
          <Chip key={t} label={t} selected={tab === t} onPress={() => setTab(t)} />
        ))}
      </Row>
      {tab === 'Summary' && (
        <>
          {report.innings.map((i, n) => (
            <ChartCard key={n} title={i.heading}>
              <Label title>{i.score}</Label>
              <Chip
                label={'View innings ' + (n + 1)}
                onPress={() => {
                  changeInnings(n);
                  setTab('Scorecard');
                }}
              />
            </ChartCard>
          ))}
          {winner && (
            <ChartCard title="Player of the match">
              <Label>
                {names[winner.id]} · {winner.runs} runs · {winner.wickets} wickets
              </Label>
              <Chip label="Award breakdown" onPress={() => setTab('Awards')} />
            </ChartCard>
          )}
        </>
      )}
      {['Scorecard', 'Overs', 'Graphs'].includes(tab) && (
        <Row>
          {report.innings.map((i, n) => (
            <Chip
              key={n}
              label={'Innings ' + (n + 1) + ' · ' + i.heading}
              selected={n === index}
              onPress={() => changeInnings(n)}
            />
          ))}
        </Row>
      )}
      {!inn && <Label>No innings recorded.</Label>}
      {tab === 'Scorecard' && inn && (
        <>
          <Label title>{inn.score}</Label>
          {inn.tables.map((t) => (
            <Figures key={t.title} table={t} />
          ))}
          <Label>Did not bat · {inn.didNotBat.join(', ') || '—'}</Label>
        </>
      )}
      {tab === 'Overs' && stats && (
        <>
          {!stats.manhattan.length && <Label>No deliveries recorded.</Label>}
          {stats.manhattan.map((o) => (
            <View key={o.over} style={{ gap: 6 }}>
              <Chip
                label={
                  'Over ' + (o.over + 1) + ' · ' + o.runs + ' runs · ' + o.wickets + ' wickets'
                }
                selected={over === o.over}
                onPress={() => expand(over === o.over ? null : o.over)}
              />
              {over === o.over &&
                lines
                  .filter((l) => l.innings === index && l.over === o.over)
                  .map((l) => <Label key={l.eventId}>{l.text}</Label>)}
            </View>
          ))}
        </>
      )}
      {tab === 'Graphs' && inn && (
        <Graphs state={state} index={index} select={changeInnings} names={names} />
      )}
      {tab === 'Awards' && (
        <>
          {!result(state) && <Label muted>Provisional awards</Label>}
          {(Object.keys(awardLabels) as AwardCode[]).map((k) => {
            const value = report.honors.winners[k],
              ids = Array.isArray(value) ? value : value ? [value] : [];
            return (
              <ChartCard key={k} title={awardLabels[k]}>
                <Label>
                  {ids.map((id) => names[id] ?? id).join(' & ') || 'No eligible performance'}
                </Label>
                {k === 'POTM' && winner && (
                  <>
                    <Label>
                      {winner.runs} ({winner.balls}) · {winner.wickets}/{winner.conceded}
                    </Label>
                    <Label>
                      Batting {winner.battingPoints} · Bowling {winner.bowlingPoints} · Fielding{' '}
                      {winner.fielding}
                    </Label>
                    <Label>
                      {winner.points.toFixed(1)} points including the winning-team adjustment
                    </Label>
                  </>
                )}
                {result(state) && <Chip label={'Edit ' + awardLabels[k]} onPress={() => edit(k)} />}
              </ChartCard>
            );
          })}
        </>
      )}
      <Sheet title="Share match" visible={share} onClose={() => sharing(false)}>
        {share && <ShareCard report={report} />}
      </Sheet>
      <Sheet
        title={editing ? awardLabels[editing] : 'Edit award'}
        visible={!!editing}
        onClose={() => edit(null)}
      >
        {error && <Label>{error}</Label>}
        {editing === 'BEST_PARTNERSHIP'
          ? graphs.flatMap((g, innings) =>
              g.partnerships.map((p, stand) => (
                <Chip
                  key={innings + '-' + stand}
                  label={
                    'Innings ' +
                    (innings + 1) +
                    ' · Stand ' +
                    (stand + 1) +
                    ' · ' +
                    p.batters.map((id) => names[id]).join(' & ') +
                    ' · ' +
                    p.runs +
                    ' runs'
                  }
                  onPress={() => override(p.batters[0]!, { innings, stand })}
                />
              )),
            )
          : participants.map((id) => (
              <Chip key={id} label={names[id] ?? id} onPress={() => override(id)} />
            ))}
      </Sheet>
    </Page>
  );
}
