import { useState, useMemo, useCallback, useRef, useEffect, memo } from 'react';
import { View } from 'react-native';
import { addDatabaseChangeListener } from 'expo-sqlite';
import { File, Paths } from 'expo-file-system';
import { useFocusEffect, useIsFocused, router } from 'expo-router';
import {
  career,
  teamCareer,
  tenMatchStreak,
  leaderboard,
  boards,
  defaultMinimums,
  qualifies,
  type Board,
  type CareerFilters,
} from 'engine';
import {
  Page,
  Label,
  Row,
  Chip,
  Segmented,
  Sheet,
  Field,
  PlayerAvatar,
  ChartCard,
} from '../../src/components/Controls';
import { useLocal } from '../../src/db/client';
import { Distribution, EconomyTrend } from '../../src/components/CareerChart';
import { careerDirectory, playerRows, teamRows } from '../../src/db/career';
import { useTheme } from '../../src/theme/ThemeProvider';

const tabs = ['Overview', 'Batting', 'Bowling', 'Fielding', 'Matches', 'Teams', 'Vs'] as const;
const filters = {
  teamId: 'Team',
  tournamentId: 'Tournament',
  venueType: 'Venue',
  ballType: 'Ball',
  oversBucket: 'Overs',
  year: 'Year',
} as const;
const fmt = (n: number | null) => (n === null ? '—' : n.toFixed(2));
function Stats({ items }: { items: Record<string, string | number> }) {
  return (
    <Row>
      {Object.entries(items).map(([key, value]) => (
        <View key={key} style={{ minWidth: 100, paddingVertical: 6 }}>
          <Label muted>{key}</Label>
          <Label>{value}</Label>
        </View>
      ))}
    </Row>
  );
}
function LayoutMeasurement() {
  const focused = useIsFocused();
  return focused ? (
    <View
      style={{ position: 'absolute', width: 1, height: 1 }}
      collapsable={false}
      onLayout={() => {
        if (
          process.env.EXPO_PUBLIC_CAREER_TIMING === '1' &&
          performance.getEntriesByName('career-tab-press').length
        ) {
          const measurement = performance.measure('career-content-layout', 'career-tab-press');
          new File(Paths.cache, 'career-layout-ms.txt').write(String(measurement.duration));
          performance.clearMarks('career-tab-press');
        }
      }}
    />
  ) : null;
}
export default function Careers() {
  const [version, reload] = useState(0);
  const stale = useRef(false);
  useEffect(() => {
    const sub = addDatabaseChangeListener((e) => {
      if (
        [
          'matches',
          'teams',
          'players',
          'team_players',
          'player_aliases',
          'tournaments',
          'performances',
          'team_match_results',
        ].includes(e.tableName)
      )
        stale.current = true;
    });
    return () => sub.remove();
  }, []);
  useFocusEffect(
    useCallback(() => {
      if (stale.current) {
        stale.current = false;
        reload((v) => v + 1);
      }
    }, []),
  );
  const retry = useCallback(() => reload((v) => v + 1), []);
  return <CareerContent version={version} retry={retry} />;
}
const CareerContent = memo(function CareerContent({
  version,
  retry,
}: {
  version: number;
  retry: () => void;
}) {
  const { repo } = useLocal(),
    {
      theme: { colors },
    } = useTheme();
  const [mode, setMode] = useState<'Players' | 'Teams' | 'Leaders'>('Players'),
    [tab, setTab] = useState<(typeof tabs)[number]>('Overview'),
    [id, select] = useState(''),
    [team, setTeam] = useState('');
  const [board, setBoard] = useState<Board>('Runs'),
    [minimums, setMinimums] = useState(defaultMinimums),
    [f, setF] = useState<CareerFilters>({}),
    [sheet, setSheet] = useState(''),
    [search, setSearch] = useState('');
  const data = useMemo(() => {
    try {
      const { players, teams, player } = careerDirectory(repo.db, id),
        side = teams.find((t) => t.id === team) ?? teams[0];
      const schedule = teamRows(repo.db, { includeAbandoned: true }),
        teamResults =
          mode === 'Teams' && side
            ? schedule.filter((r) => qualifies(r, { ...f, teamId: side.id }))
            : [];
      const rows =
        mode === 'Players' && !player
          ? []
          : playerRows(
              repo.db,
              mode === 'Teams' && side ? { ...f, teamId: side.id } : f,
              mode === 'Players' ? player?.id : undefined,
            );
      const c = career(mode === 'Players' ? rows : []),
        record = teamCareer(teamResults);
      const playerNames = new Map(players.map((p) => [p.id, p.name])),
        teamNames = new Map(teams.map((t) => [t.id, t.name]));
      const tournaments = new Map(
        (sheet === 'Filters'
          ? repo.db.all<{ id: string; name: string }>('select id,name from tournaments')
          : []
        ).map((t) => [t.id, t.name]),
      );
      const titles = new Map(
        (tab === 'Matches'
          ? repo.db.all<{ id: string; title: string }>(
              'select id,title from matches where deleted_at is null',
            )
          : []
        ).map((m) => [m.id, m.title]),
      );
      return {
        players,
        teams,
        player,
        side,
        rows,
        teamResults,
        schedule,
        c,
        record,
        playerNames,
        teamNames,
        tournaments,
        titles,
        squad: side && mode === 'Teams' ? repo.members(side.id) : [],
        streak: mode === 'Players' && tenMatchStreak(rows, schedule),
        rankings: mode === 'Leaders' ? leaderboard(rows, board, minimums) : [],
        top:
          mode === 'Teams'
            ? (['Runs', 'Wickets'] as const).map((b) => [b, leaderboard(rows, b)[0]] as const)
            : [],
      };
    } catch (e) {
      return { error: String(e) };
    }
  }, [repo, id, team, mode, board, minimums, f, version, sheet, tab]);
  if ('error' in data)
    return (
      <Page>
        <Label>{data.error}</Label>
        <Chip label="Retry" onPress={retry} />
      </Page>
    );
  const { player, side, c, rows, record, playerNames, teamNames, schedule, teamResults } = data;
  const playerName = (key: string) => playerNames.get(key) ?? 'Archived player',
    teamName = (key: string) => teamNames.get(key) ?? 'Archived team';
  function choosePlayer(key: string) {
    select(key);
    setMode('Players');
    setTab('Overview');
    setSheet('');
  }
  const matchIds =
    tab === 'Matches'
      ? [
          ...new Set(
            [...rows]
              .sort((a, b) => b.date - a.date || b.matchId.localeCompare(a.matchId))
              .map((p) => p.matchId),
          ),
        ]
      : [];
  return (
    <Page>
      <Label title>Career stats</Label>
      <Segmented
        options={['Players', 'Teams', 'Leaders'] as const}
        value={mode}
        onChange={setMode}
      />
      <Row>
        {mode !== 'Leaders' && (
          <Chip
            label={
              mode === 'Players' ? (player?.name ?? 'Select player') : (side?.name ?? 'Select team')
            }
            onPress={() => {
              setSearch('');
              setSheet('Select');
            }}
          />
        )}
        <Chip label="Filters" onPress={() => setSheet('Filters')} />
      </Row>
      {mode === 'Players' && player && (
        <>
          <Row>
            <PlayerAvatar name={player.name} color={player.avatar_color} photo={player.photo_uri} />
            <Label title>{player.nickname || player.name}</Label>
            {player.role && <Label>{player.role}</Label>}
          </Row>
          <Segmented options={tabs} value={tab} onChange={setTab} />
          {c.matches === 0 && <Label muted>No completed matches for these filters.</Label>}
          {tab === 'Overview' && (
            <>
              <Stats
                items={{ Matches: c.matches, Runs: c.runs, Wickets: c.wickets, POTMs: c.potms }}
              />
              <View>
                {process.env.EXPO_PUBLIC_CAREER_TIMING === '1' && <LayoutMeasurement />}
                <ChartCard title="Last five innings">
                  <Row>
                    {[...c.form].reverse().map((p) => (
                      <View
                        key={p.matchId + p.innings}
                        style={{ justifyContent: 'flex-end', height: 90 }}
                      >
                        <View
                          style={{
                            width: 28,
                            height: Math.max(2, (50 * p.runs) / Math.max(1, c.high)),
                            backgroundColor: colors.primary,
                          }}
                        />
                        <Label>
                          {p.runs}
                          {!p.out && '*'}
                        </Label>
                      </View>
                    ))}
                  </Row>
                </ChartCard>
              </View>
              <Label>Badges</Label>
              <Label muted>
                {[...c.badges, ...(data.streak ? ['10-match streak'] : [])].join(' · ') ||
                  'No badges yet'}
              </Label>
            </>
          )}
          {tab === 'Batting' && (
            <>
              <Stats
                items={{
                  Innings: c.innings,
                  'Not outs': c.notOuts,
                  Runs: c.runs,
                  Balls: c.balls,
                  Highest: c.innings ? c.high + (c.highNotOut ? '*' : '') : '—',
                  Average: fmt(c.average),
                  'Strike rate': fmt(c.sr),
                  Fours: c.fours,
                  Sixes: c.sixes,
                  '30s': c.thirties,
                  '50s': c.fifties,
                  '100s': c.hundreds,
                  Ducks: c.ducks,
                  'Golden ducks': c.golden,
                  'Boundary %': fmt(c.boundaryPct),
                  'Dot %': fmt(c.dotPct),
                }}
              />
              <ChartCard title="Dismissals">
                <Distribution values={c.dismissals} />
              </ChartCard>
            </>
          )}
          {tab === 'Bowling' && (
            <>
              <Stats
                items={{
                  Wickets: c.wickets,
                  'Legal balls': c.legal,
                  'Runs conceded': c.conceded,
                  Best: c.best ? c.best.w + '/' + c.best.r : '—',
                  Economy: fmt(c.economy),
                  Average: fmt(c.bowlAverage),
                  'Strike rate': fmt(c.bowlSr),
                  Maidens: c.maidens,
                  Dots: c.bowlDots,
                  Wides: c.wides,
                  'No-balls': c.noBalls,
                  '3W': c.three,
                  '5W': c.five,
                  'Hat-tricks': c.hatTricks,
                }}
              />
              <ChartCard title="Recent economy">
                <EconomyTrend values={c.economyTrend} />
              </ChartCard>
            </>
          )}
          {tab === 'Fielding' && (
            <Stats
              items={{
                Catches: c.catches,
                'Keeper catches': c.keeper,
                Stumpings: c.stumpings,
                'Direct run outs': c.direct,
                'Assisted run outs': c.assisted,
              }}
            />
          )}
          {tab === 'Teams' &&
            [...new Set(rows.map((r) => r.teamId))].map((t) => {
              const v = career(rows.filter((r) => r.teamId === t));
              return (
                <ChartCard key={t} title={teamName(t)}>
                  <Stats items={{ Matches: v.matches, Runs: v.runs, Wickets: v.wickets }} />
                </ChartCard>
              );
            })}
          {tab === 'Matches' &&
            matchIds.map((matchId) => (
              <Chip
                key={matchId}
                label={data.titles.get(matchId) ?? 'Match'}
                onPress={() => router.push({ pathname: '/analysis', params: { id: matchId } })}
              />
            ))}
          {tab === 'Vs' &&
            (c.duels.length ? (
              c.duels.map((d) => (
                <ChartCard key={d.bowler} title={playerName(d.bowler)}>
                  <Stats items={{ Runs: d.runs, Balls: d.balls, Dismissals: d.dismissals }} />
                </ChartCard>
              ))
            ) : (
              <Label muted>No recorded matchups.</Label>
            ))}
        </>
      )}
      {mode === 'Teams' && side && (
        <>
          <Label title>{side.name}</Label>
          <Stats
            items={{
              Played: record.matches,
              Wins: record.wins,
              Losses: record.losses,
              Ties: record.ties,
              'No result': record.noResults,
              Abandoned: record.abandoned,
              'Win %': fmt(record.winPct),
              'Won toss · win %': fmt(record.tossWinPct),
              'Bat first · win %': fmt(record.batFirstPct),
              'Chase · win %': fmt(record.chasingPct),
              Highest: record.highest ?? '—',
              Lowest: record.lowest ?? '—',
              'Biggest win (runs)': record.biggestRuns,
              'Biggest win (wickets)': record.biggestWickets,
            }}
          />
          <Label>Recent results</Label>
          <Label>
            {[...teamResults]
              .sort((a, b) => b.date - a.date)
              .slice(0, 5)
              .map((t) => (t.winnerTeamId ? (t.winnerTeamId === side.id ? 'W' : 'L') : t.kind))
              .join(' · ') || 'No results yet'}
          </Label>
          {data.top.map(
            ([b, p]) =>
              p && (
                <Label key={b}>
                  Most {b.toLowerCase()} · {playerName(p.id)} · {p.label}
                </Label>
              ),
          )}
          <Label>Win rate by venue</Label>
          <Distribution
            values={{
              Wins: record.wins,
              Losses: record.losses,
              Ties: record.ties,
              'No result': record.noResults,
              Abandoned: record.abandoned,
            }}
          />
          {[...new Set(teamResults.map((r) => r.venueType))].map((v) => (
            <Label key={v}>
              {v} · {fmt(teamCareer(teamResults.filter((r) => r.venueType === v)).winPct)}%
            </Label>
          ))}
          <Label>Squad</Label>
          <Row>
            {data.squad.map((p) => (
              <Chip key={p} label={playerName(p)} onPress={() => choosePlayer(p)} />
            ))}
          </Row>
        </>
      )}
      {mode === 'Leaders' && (
        <>
          <Chip label={board} onPress={() => setSheet('Leaderboard')} />
          {data.rankings.map((p, i) => (
            <Chip
              key={p.id}
              label={i + 1 + '. ' + playerName(p.id) + ' · ' + p.label}
              onPress={() => choosePlayer(p.id)}
            />
          ))}
          {!data.rankings.length && <Label>No qualifying players.</Label>}
          <Label muted>
            Average ≥ {minimums.innings} innings · Strike rate ≥ {minimums.balls} balls · Economy ≥{' '}
            {minimums.bowlingBalls} legal balls
          </Label>
        </>
      )}
      {((mode === 'Teams' && !side) || (mode === 'Players' && !player)) && (
        <Label muted>Add your squad to see career profiles.</Label>
      )}
      {sheet !== '' && (
        <Sheet visible title={sheet} onClose={() => setSheet('')}>
          {sheet === 'Select' && (
            <>
              <Field label="Search" value={search} onChange={setSearch} />
              {(mode === 'Players' ? data.players : data.teams)
                .filter((p) => p.name.toLowerCase().includes(search.toLowerCase()))
                .map((p) => (
                  <Chip
                    key={p.id}
                    label={p.name}
                    onPress={() => {
                      if (mode === 'Players') choosePlayer(p.id);
                      else setTeam(p.id);
                      setSheet('');
                    }}
                  />
                ))}
            </>
          )}
          {sheet === 'Filters' && (
            <>
              {(Object.keys(filters) as (keyof typeof filters)[])
                .filter((k) => mode !== 'Teams' || k !== 'teamId')
                .map((k) => (
                  <View key={k}>
                    <Label>{filters[k]}</Label>
                    <Row>
                      <Chip label="All" selected={!f[k]} onPress={() => setF({ ...f, [k]: '' })} />
                      {[
                        ...new Set(
                          schedule
                            .map((t) =>
                              k === 'year' ? String(new Date(t.date).getUTCFullYear()) : t[k],
                            )
                            .filter(Boolean),
                        ),
                      ]
                        .sort()
                        .map((v) => (
                          <Chip
                            key={v}
                            selected={f[k] === v}
                            label={
                              k === 'teamId'
                                ? teamName(v)
                                : k === 'tournamentId'
                                  ? (data.tournaments.get(v) ?? v)
                                  : v
                            }
                            onPress={() => setF({ ...f, [k]: v })}
                          />
                        ))}
                    </Row>
                  </View>
                ))}
              <Chip
                label="Include super overs"
                selected={!!f.includeSuperOvers}
                onPress={() => setF({ ...f, includeSuperOvers: !f.includeSuperOvers })}
              />
              <Chip
                label="Include abandoned matches"
                selected={!!f.includeAbandoned}
                onPress={() => setF({ ...f, includeAbandoned: !f.includeAbandoned })}
              />
              <Chip label="Reset filters" onPress={() => setF({})} />
            </>
          )}
          {sheet === 'Leaderboard' && (
            <>
              <Segmented options={boards} value={board} onChange={setBoard} />
              {(Object.keys(minimums) as (keyof typeof minimums)[]).map((k) => (
                <Field
                  key={k}
                  label={
                    {
                      innings: 'Average minimum innings',
                      balls: 'Strike rate minimum balls',
                      bowlingBalls: 'Economy minimum balls',
                    }[k]
                  }
                  value={String(minimums[k])}
                  onChange={(s) => {
                    if (/^\d{0,5}$/.test(s)) setMinimums({ ...minimums, [k]: Number(s) });
                  }}
                />
              ))}
            </>
          )}
          <Chip label="Done" onPress={() => setSheet('')} />
        </Sheet>
      )}
    </Page>
  );
});
