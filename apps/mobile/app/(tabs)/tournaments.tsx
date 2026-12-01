import { useCallback, useMemo, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { View, ScrollView } from 'react-native';
import {
  formats,
  boards,
  defaultMinimums,
  defaultPoints,
  tieCriteria,
  isKnockout,
  ICC_STANDARD,
  GULLY,
  BOX_CRICKET,
  type TournamentFormat,
  type Criterion,
  type Board,
} from 'engine';
import {
  Page,
  Label,
  Chip,
  Row,
  Segmented,
  Sheet,
  Field,
  ChartCard,
} from '../../src/components/Controls';
import { useLocal } from '../../src/db/client';
import {
  createTournament,
  scheduleReplay,
  editFixture,
  listTournaments,
  tournamentStats,
  tournamentView,
  withdraw,
} from '../../src/db/tournaments';

const tabs = ['Fixtures', 'Table', 'Bracket', 'Stats', 'Awards', 'Teams'] as const;
const labels: Record<TournamentFormat, string> = {
  LEAGUE: 'League',
  KNOCKOUT: 'Knockout',
  GROUPS_KO: 'Groups + knockout',
  CUSTOM: 'Custom',
};
const presets = { Gully: GULLY, Box: BOX_CRICKET, ICC: ICC_STANDARD };
function date(value: string) {
  if (!value.trim()) return null;
  const n = Date.parse(value + 'T00:00:00Z');
  if (!Number.isFinite(n) || new Date(n).toISOString().slice(0, 10) !== value)
    throw Error('Enter a date as YYYY-MM-DD.');
  return n;
}
const day = (n: number | null) => (n === null ? '' : new Date(n).toISOString().slice(0, 10));
export default function Tournaments() {
  const { repo } = useLocal(),
    [id, select] = useState(''),
    [version, refresh] = useState(0),
    [tab, setTab] = useState<(typeof tabs)[number]>('Fixtures'),
    [modal, show] = useState(''),
    [error, fail] = useState('');
  useFocusEffect(
    useCallback(() => {
      refresh((v) => v + 1);
    }, []),
  );
  const [name, setName] = useState(''),
    [format, setFormat] = useState<TournamentFormat>('LEAGUE'),
    [selected, pick] = useState<string[]>([]),
    [overs, setOvers] = useState('10'),
    [preset, setPreset] = useState<keyof typeof presets>('Gully'),
    [double, setDouble] = useState(false),
    [advance, setAdvance] = useState('2'),
    [withdrawal, setPolicy] = useState<'Walkover' | 'Void'>('Walkover'),
    [start, setStart] = useState(''),
    [end, setEnd] = useState(''),
    [venues, setVenues] = useState(''),
    [points, setPoints] = useState(defaultPoints),
    [order, setOrder] = useState<Criterion[]>([...tieCriteria]);
  const [fixture, setFixture] = useState<string | null>(null),
    [a, setA] = useState(''),
    [b, setB] = useState(''),
    [scheduled, setScheduled] = useState(''),
    [venue, setVenue] = useState<string | null>(null),
    [target, setTarget] = useState(''),
    [board, setBoard] = useState<Board>('Runs'),
    [min, setMin] = useState(defaultMinimums);
  const store = useMemo(() => {
    try {
      const saved = listTournaments(repo),
        teams = repo.listTeams(),
        view = id ? tournamentView(repo, id) : null;
      const stats =
        view && (tab === 'Stats' || tab === 'Awards')
          ? tournamentStats(repo, id, view.totals, min)
          : null;
      return {
        saved,
        teams,
        view,
        stats,
        players: new Map(repo.listPlayers().map((p) => [p.id, p.name])),
        places: new Map(
          repo.db
            .all<{ id: string; name: string }>('select id,name from venues')
            .map((v) => [v.id, v.name]),
        ),
      };
    } catch (e) {
      return { error: String(e) };
    }
  }, [id, version, repo, tab, min]);
  function act(fn: () => void) {
    try {
      fail('');
      fn();
      refresh((v) => v + 1);
      show('');
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e));
    }
  }
  if ('error' in store)
    return (
      <Page>
        <Label>{store.error}</Label>
        <Chip label="Retry" onPress={() => refresh((v) => v + 1)} />
        <Chip label="All tournaments" onPress={() => select('')} />
      </Page>
    );
  const { view, teams, stats } = store,
    team = (key: string | null) =>
      key ? (teams.find((t) => t.id === key)?.name ?? 'Archived team') : 'TBD';
  const open = (sheet: string) => {
    fail('');
    show(sheet);
  };
  function edit(g?: NonNullable<typeof view>['schedule'][number]) {
    setFixture(g?.fixture.id ?? null);
    setA(g?.a ?? '');
    setB(g?.b ?? '');
    setScheduled(day(g?.fixture.scheduled_at ?? null));
    setVenue(g?.fixture.venue_id ?? view?.policy.venues[0] ?? null);
    open('Edit fixture');
  }
  const current = view?.schedule.find((g) => g.fixture.id === fixture);
  return (
    <Page>
      <Label title>{view?.t.name ?? 'Tournaments'}</Label>
      {!view ? (
        <>
          <Chip label="Create tournament" onPress={() => open('Create tournament')} />
          {!store.saved.length && <Label muted>No tournaments yet.</Label>}
          {store.saved.map((t) => (
            <Chip
              key={t.id}
              label={t.name}
              onPress={() => {
                select(t.id);
                setTab('Fixtures');
              }}
            />
          ))}
        </>
      ) : (
        <>
          <Row>
            <Chip label="All tournaments" onPress={() => select('')} />
            <Label>
              {view.done ? 'Complete' : 'Live'} · {labels[view.format]}
            </Label>
          </Row>
          {view.t.start_date || view.t.end_date ? (
            <Label muted>
              {day(view.t.start_date)} — {day(view.t.end_date)}
            </Label>
          ) : null}
          {view.champion && <Label>Champion · {team(view.champion)}</Label>}
          <Segmented options={tabs} value={tab} onChange={setTab} />
          {(tab === 'Fixtures' || tab === 'Bracket') && (
            <>
              {view.format === 'CUSTOM' && tab === 'Fixtures' && (
                <Chip label="Add fixture" onPress={() => edit()} />
              )}
              {!view.schedule.filter((g) => tab === 'Fixtures' || isKnockout(g.round)).length && (
                <Label muted>
                  {tab === 'Bracket' ? 'No knockout rounds in this format.' : 'No fixtures yet.'}
                </Label>
              )}
              {view.schedule
                .filter((g) => tab === 'Fixtures' || isKnockout(g.round))
                .map((g, i, arr) => (
                  <View key={g.fixture.id} style={{ gap: 8 }}>
                    {(i === 0 ||
                      arr[i - 1]?.round !== g.round ||
                      arr[i - 1]?.group !== g.group) && (
                      <Label title>
                        {g.group ? 'Group ' + g.group + ' · ' : ''}
                        {g.round}
                      </Label>
                    )}
                    <ChartCard
                      title={
                        team(g.a) + (g.status === 'Bye' && !g.b ? ' · bye' : ' vs ' + team(g.b))
                      }
                    >
                      <Label muted>
                        {g.status}
                        {g.winner ? ' · ' + team(g.winner) : ''}
                        {g.fixture.scheduled_at ? ' · ' + day(g.fixture.scheduled_at) : ''}
                        {g.fixture.venue_id ? ' · ' + store.places.get(g.fixture.venue_id) : ''}
                      </Label>
                      {g.score && !g.winner && isKnockout(g.round) && (
                        <Chip
                          label="Schedule replay"
                          onPress={() => act(() => scheduleReplay(repo, id, g.fixture.id))}
                        />
                      )}
                      {g.fixture.match_id ? (
                        <Chip
                          label={g.score ? 'Scorecard' : 'Resume scoring'}
                          onPress={() =>
                            router.push({
                              pathname: g.score ? '/analysis' : '/live',
                              params: { id: g.fixture.match_id! },
                            })
                          }
                        />
                      ) : (
                        <Row>
                          {g.status === 'Scheduled' && (
                            <Chip
                              label="Score now"
                              onPress={() =>
                                router.push({
                                  pathname: '/setup',
                                  params: { fixture: g.fixture.id },
                                })
                              }
                            />
                          )}
                          {!['Walkover A', 'Walkover B', 'Void'].includes(g.status) && (
                            <Chip label="Edit fixture" onPress={() => edit(g)} />
                          )}
                        </Row>
                      )}
                    </ChartCard>
                  </View>
                ))}
              {view.history.map((f) => (
                <Chip
                  key={f.id}
                  label={
                    f.round +
                    ' · previous scorecard · ' +
                    team(f.team_a_id) +
                    ' vs ' +
                    team(f.team_b_id)
                  }
                  onPress={() =>
                    router.push({ pathname: '/analysis', params: { id: f.match_id! } })
                  }
                />
              ))}
            </>
          )}
          {tab === 'Table' && (
            <>
              {view.format === 'KNOCKOUT' ? (
                <Label>See Bracket for knockout results.</Label>
              ) : (
                [...new Set(view.entries.map((e) => e.group))].map((group) => (
                  <View key={group} style={{ gap: 8 }}>
                    <Label title>{group ? 'Group ' + group : 'Standings'}</Label>
                    <ScrollView horizontal>
                      <View>
                        {[
                          ['Team', 'P', 'W', 'L', 'T', 'NR', 'Pts', 'NRR', 'Form'],
                          ...view.table
                            .filter((t) => t.group === group)
                            .map((t) => [
                              team(t.id),
                              t.played,
                              t.wins,
                              t.losses,
                              t.ties,
                              t.nr,
                              t.points,
                              t.nrr.toFixed(3),
                              t.form,
                            ]),
                        ].map((row, i) => (
                          <View key={i}>
                            <View style={{ flexDirection: 'row' }}>
                              {row.map((v, j) => (
                                <View
                                  key={j}
                                  style={{
                                    width: j === 0 ? 132 : j > 6 ? 72 : 36,
                                    paddingVertical: 6,
                                  }}
                                >
                                  <Label>{v}</Label>
                                </View>
                              ))}
                            </View>
                            {group && i === view.policy.advance && (
                              <Label muted>Qualification cut · top {view.policy.advance}</Label>
                            )}
                          </View>
                        ))}
                      </View>
                    </ScrollView>
                  </View>
                ))
              )}
            </>
          )}
          {tab === 'Stats' && stats && (
            <>
              <Chip label={board} onPress={() => open('Leaderboard')} />
              <Label muted>
                Average ≥ {min.innings} innings · Strike rate ≥ {min.balls} balls · Economy ≥{' '}
                {min.bowlingBalls} legal balls
              </Label>
              {!stats.rankings[board].length && <Label>No qualifying players.</Label>}
              {stats.rankings[board].map((p) => (
                <Label key={p.id}>
                  {store.players.get(p.id) ?? 'Archived player'} · {p.label}
                </Label>
              ))}
            </>
          )}
          {tab === 'Awards' &&
            stats &&
            Object.entries(stats.winners).map(([award, p]) => (
              <ChartCard key={award} title={award}>
                <Label>
                  {p ? (store.players.get(p) ?? 'Archived player') : 'No qualifying performance'}
                </Label>
              </ChartCard>
            ))}
          {tab === 'Teams' &&
            view.entries.map((e) => (
              <Row key={e.id}>
                <Label>
                  {team(e.id)} {e.group && '· Group ' + e.group}
                </Label>
                {e.withdrawn ? (
                  <Label muted>Withdrawn</Label>
                ) : (
                  <Chip
                    label="Withdraw"
                    accessibilityLabel={'Withdraw ' + team(e.id)}
                    onPress={() => {
                      setTarget(e.id);
                      open('Withdraw team');
                    }}
                  />
                )}
              </Row>
            ))}
        </>
      )}
      {!!error && !modal && <Label>{error}</Label>}
      {!!modal && (
        <Sheet visible title={modal} onClose={() => show('')}>
          {modal === 'Create tournament' && (
            <>
              <Field label="Tournament name" value={name} onChange={setName} />
              <Row>
                {formats.map((f) => (
                  <Chip
                    key={f}
                    label={labels[f]}
                    selected={f === format}
                    onPress={() => setFormat(f)}
                  />
                ))}
              </Row>
              <Field label="Start date (YYYY-MM-DD)" value={start} onChange={setStart} />
              <Field label="End date (YYYY-MM-DD)" value={end} onChange={setEnd} />
              <Field label="Venues (comma separated)" value={venues} onChange={setVenues} />
              <Field label="Overs per innings" value={overs} onChange={setOvers} />
              <Segmented
                options={['Gully', 'Box', 'ICC'] as const}
                value={preset}
                onChange={setPreset}
              />
              {(format === 'LEAGUE' || format === 'GROUPS_KO') && (
                <Chip
                  label="Double round robin"
                  selected={double}
                  onPress={() => setDouble(!double)}
                />
              )}
              {format === 'GROUPS_KO' && (
                <Field label="Qualifiers per group" value={advance} onChange={setAdvance} />
              )}
              <Label>Teams in seed order</Label>
              {!teams.length && (
                <Chip
                  label="Add teams in Squad"
                  onPress={() => {
                    show('');
                    router.navigate('/squad');
                  }}
                />
              )}
              <Row>
                {teams.map((t) => (
                  <Chip
                    key={t.id}
                    label={
                      t.name + (selected.includes(t.id) ? ' · ' + (selected.indexOf(t.id) + 1) : '')
                    }
                    selected={selected.includes(t.id)}
                    onPress={() =>
                      pick(
                        selected.includes(t.id)
                          ? selected.filter((s) => s !== t.id)
                          : [...selected, t.id],
                      )
                    }
                  />
                ))}
              </Row>
              <Label>Points</Label>
              {(Object.keys(points) as (keyof typeof points)[]).map((k) => (
                <Field
                  key={k}
                  label={k.toUpperCase()}
                  value={String(points[k])}
                  onChange={(s) => {
                    if (/^\d{0,3}$/.test(s)) setPoints({ ...points, [k]: Number(s) });
                  }}
                />
              ))}
              <Label>Tie-break order · tap to move first</Label>
              <Row>
                {order.map((k) => (
                  <Chip
                    key={k}
                    label={k}
                    onPress={() => setOrder([k, ...order.filter((c) => c !== k)])}
                  />
                ))}
              </Row>
              <Label>Remaining fixtures after withdrawal</Label>
              <Segmented
                options={['Walkover', 'Void'] as const}
                value={withdrawal}
                onChange={setPolicy}
              />
              <Chip
                label="Create"
                onPress={() =>
                  act(() => {
                    const next = createTournament(repo, {
                      name,
                      format,
                      ids: selected,
                      double,
                      overs: Number(overs),
                      rules: presets[preset],
                      points: { ...points, advance: Number(advance), withdrawal },
                      order,
                      start: date(start),
                      end: date(end),
                      venueNames: venues.split(','),
                    });
                    select(next);
                    setTab('Fixtures');
                    setName('');
                    pick([]);
                  })
                }
              />
            </>
          )}
          {modal === 'Withdraw team' && (
            <>
              <Label>
                Withdraw {team(target)}? Remaining fixtures follow the{' '}
                {view?.policy.withdrawal.toLowerCase()} rule.
              </Label>
              <Chip
                label="Confirm withdrawal"
                onPress={() => act(() => withdraw(repo, id, target))}
              />
            </>
          )}
          {modal === 'Edit fixture' && view && (
            <>
              {(!current || !isKnockout(current.round)) &&
                [0, 1].map((i) => (
                  <View key={i}>
                    <Label>Side {i + 1}</Label>
                    <Row>
                      {view.entries
                        .filter(
                          (e) => !e.withdrawn && (!current?.group || current.group === e.group),
                        )
                        .map((e) => (
                          <Chip
                            key={e.id}
                            label={team(e.id)}
                            selected={(i ? b : a) === e.id}
                            onPress={() => (i ? setB(e.id) : setA(e.id))}
                          />
                        ))}
                    </Row>
                  </View>
                ))}
              <Field
                label="Scheduled date (YYYY-MM-DD)"
                value={scheduled}
                onChange={setScheduled}
              />
              <Row>
                <Chip label="No venue" selected={!venue} onPress={() => setVenue(null)} />
                {view.policy.venues.map((v) => (
                  <Chip
                    key={v}
                    label={store.places.get(v) ?? v}
                    selected={venue === v}
                    onPress={() => setVenue(v)}
                  />
                ))}
              </Row>
              <Chip
                label="Save fixture"
                onPress={() =>
                  act(() => editFixture(repo, id, fixture, a, b, date(scheduled), venue))
                }
              />
            </>
          )}
          {modal === 'Leaderboard' && (
            <>
              <Segmented options={boards} value={board} onChange={setBoard} />
              {(Object.keys(min) as (keyof typeof min)[]).map((k) => (
                <Field
                  key={k}
                  label={'Minimum ' + k}
                  value={String(min[k])}
                  onChange={(s) => {
                    if (/^\d{0,5}$/.test(s)) setMin({ ...min, [k]: Number(s) });
                  }}
                />
              ))}
            </>
          )}
          {!!error && <Label>{error}</Label>}
        </Sheet>
      )}
    </Page>
  );
}
