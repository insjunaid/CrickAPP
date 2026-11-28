import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FlipInXDown } from 'react-native-reanimated';
import { GULLY, BOX_CRICKET, ICC_STANDARD, fresh } from 'engine';
import { configSchema, rulesSchema, type MatchConfig, type MatchRules } from 'shared';
import { Page, Label, Row, Chip, Field, Sheet } from '../src/components/Controls';
import { CustomDismissals } from '../src/components/CustomDismissals';
import { Openers } from '../src/components/Openers';
import { useLocal } from '../src/db/client';
import { startMatch, loadMatch } from '../src/db/matches';
const steps = ['Type', 'Teams', 'Squads', 'Settings', 'Toss', 'Openers'];
const presets = { Gully: GULLY, Box: BOX_CRICKET, ICC: ICC_STANDARD };
export default function Setup() {
  const { repo } = useLocal();
  const { rematch } = useLocalSearchParams<{ rematch?: string }>();
  const [previous] = useState(() => (rematch ? loadMatch(repo, rematch).initialConfig : null));
  const [fixtureId, selectFixture] = useState('');
  const fixtures = repo.db.all<{
    id: string;
    tournament_id: string;
    team_a_id: string;
    team_b_id: string;
  }>(
    'select f.id,f.tournament_id,f.team_a_id,f.team_b_id from fixtures f join teams a on a.id=f.team_a_id join teams b on b.id=f.team_b_id where f.match_id is null and f.deleted_at is null and a.deleted_at is null and b.deleted_at is null order by f.match_no',
  );
  const fixture = fixtures.find((f) => f.id === fixtureId);
  const [matchId] = useState(repo.newId),
    [step, stepTo] = useState(0),
    [err, error] = useState('');
  const [format, setFormat] = useState<MatchConfig['format']>(previous?.format ?? 'LIMITED_OVERS');
  const [teams, setTeams] = useState(previous?.teams.map((t) => t.teamId) ?? ['', '']),
    [titles, setTitles] = useState(['Team A', 'Team B']),
    [squads, setSquads] = useState<string[][]>(
      previous?.teams.map((t) => t.squad.map((p) => p.playerId)) ?? [[], []],
    ),
    [side, setSide] = useState(0),
    [input, setInput] = useState('');
  const [roles, setRoles] = useState<Record<string, string[]>>({}),
    [commonFlags, flags] = useState<
      Record<string, { batsForBoth: boolean; bowlsForBoth: boolean; homeTeamId: string }>
    >({});
  const [rules, setRules] = useState<MatchRules>(previous?.rules ?? GULLY),
    [edit, setEdit] = useState(false),
    [overs, setOvers] = useState(String(previous?.oversPerInnings ?? 6));
  const [venue, setVenue] = useState<MatchConfig['venueType']>(previous?.venueType ?? 'GULLY'),
    [ball, setBall] = useState<MatchConfig['ballType']>(previous?.ballType ?? 'TENNIS');
  const [winner, win] = useState(0),
    [decision, decide] = useState<'BAT' | 'BOWL'>('BAT'),
    [coin, flip] = useState(''),
    [call, setCall] = useState('Heads');
  const players = repo.listPlayers(),
    saved = repo.listTeams(),
    names = Object.fromEntries([...players, ...saved].map((x) => [x.id, x.name]));
  const overlaps = squads[0]!.filter((id) => squads[1]!.includes(id));
  const config: MatchConfig = {
    ...(fixture ? { fixtureId: fixture.id, tournamentId: fixture.tournament_id } : {}),
    matchId,
    format,
    oversPerInnings: Number(overs),
    venueType: venue,
    ballType: ball,
    rules: { ...rules, singleBatting: format === 'SINGLE_BATTING' || rules.singleBatting },
    teams: [0, 1].map((i) => ({
      teamId: teams[i]!,
      squad: squads[i]!.map((playerId) => {
        const role = roles[teams[i] + playerId] ?? [];
        return {
          playerId,
          isCaptain: role.includes('C'),
          isViceCaptain: role.includes('VC'),
          isKeeper: role.includes('WK'),
        };
      }),
    })) as MatchConfig['teams'],
    commonPlayers: overlaps.map((playerId) => ({
      playerId,
      ...(commonFlags[playerId] ?? {
        homeTeamId: teams[0]!,
        batsForBoth: true,
        bowlsForBoth: true,
      }),
    })),
  };
  const toss = { winnerTeamId: teams[winner]!, decision },
    preview = fresh(config);
  preview.toss = toss;
  function guard(fn: () => void) {
    try {
      error('');
      fn();
    } catch (e) {
      error(e instanceof Error ? e.message : String(e));
    }
  }
  function changeTeam(i: number, id: string) {
    setTeams(teams.map((t, j) => (i === j ? id : t)));
    setSquads(squads.map((s, j) => (i === j ? repo.members(id) : s)));
  }
  function selectSquad(ids: string[]) {
    setSquads(squads.map((s, i) => (i === side ? ids : s)));
  }
  function next() {
    guard(() => {
      if (step === 1) {
        const selected = teams.map(
          (id, i) =>
            id ||
            repo.saveTeam(
              {
                name: titles[i]!,
                short_name: titles[i]!.slice(0, 4),
                color: i ? '#B74752' : '#19755B',
              },
              [],
            ),
        );
        if (selected[0] === selected[1]) throw Error('Choose two different teams.');
        setTeams(selected);
      }
      if (step === 3) {
        const parsed = configSchema.safeParse(config);
        if (!parsed.success) throw Error(parsed.error.issues.map((i) => i.message).join('\n'));
      }
      stepTo(step + 1);
    });
  }
  return (
    <Page key={step}>
      <Label muted>Match setup · {step + 1} of 6</Label>
      <Label title>{steps[step]}</Label>
      {step === 0 && (
        <Row>
          {(['LIMITED_OVERS', 'SINGLE_BATTING', 'SUPER_OVER_ONLY'] as const).map((f, i) => (
            <Chip
              key={f}
              label={['Quick match', 'Single batting', 'Super over'][i]!}
              selected={format === f}
              onPress={() => {
                setFormat(f);
                selectFixture('');
              }}
            />
          ))}
          <Chip label="From tournament" disabled={!fixtures.length} onPress={() => setEdit(true)} />
          <Sheet title="Tournament fixture" visible={edit} onClose={() => setEdit(false)}>
            {fixtures.map((f) => (
              <Chip
                key={f.id}
                label={names[f.team_a_id] + ' vs ' + names[f.team_b_id]}
                onPress={() => {
                  selectFixture(f.id);
                  setTeams([f.team_a_id, f.team_b_id]);
                  setSquads([repo.members(f.team_a_id), repo.members(f.team_b_id)]);
                  setEdit(false);
                  stepTo(1);
                }}
              />
            ))}
          </Sheet>
        </Row>
      )}
      {step === 1 &&
        [0, 1].map((i) => (
          <Row key={i}>
            <Label>Side {i + 1}</Label>
            {saved
              .filter((t) => !fixture || t.id === teams[i])
              .map((t) => (
                <Chip
                  key={t.id}
                  label={t.name}
                  selected={teams[i] === t.id}
                  onPress={() => changeTeam(i, t.id)}
                />
              ))}
            {!fixture && (
              <Field
                label={'New team ' + (i + 1)}
                value={titles[i]!}
                onChange={(v) => {
                  changeTeam(i, '');
                  setTitles(titles.map((t, j) => (i === j ? v : t)));
                }}
              />
            )}
          </Row>
        ))}
      {step === 2 && (
        <>
          <Row>
            {teams.map((id, i) => (
              <Chip
                key={id}
                label={names[id] ?? id}
                selected={i === side}
                onPress={() => setSide(i)}
              />
            ))}
          </Row>
          <Field label="Player names, separated by commas" value={input} onChange={setInput} />
          <Chip
            label="Add players"
            onPress={() =>
              guard(() => {
                selectSquad([...squads[side]!, ...repo.quickAdd(input)]);
                setInput('');
              })
            }
          />
          {players.map((p) => {
            const selected = squads[side]!.includes(p.id),
              k = teams[side] + p.id,
              r = roles[k] ?? [];
            return (
              <Row key={p.id}>
                <Chip
                  label={p.name}
                  selected={selected}
                  onPress={() =>
                    selectSquad(
                      selected
                        ? squads[side]!.filter((id) => id !== p.id)
                        : [...squads[side]!, p.id],
                    )
                  }
                />
                {selected &&
                  ['C', 'VC', 'WK'].map((role) => (
                    <Chip
                      key={role}
                      label={role}
                      selected={r.includes(role)}
                      onPress={() =>
                        setRoles({
                          ...roles,
                          [k]: r.includes(role) ? r.filter((x) => x !== role) : [...r, role],
                        })
                      }
                    />
                  ))}
              </Row>
            );
          })}
          {config.commonPlayers.map((p) => (
            <Row key={p.playerId}>
              <Label>⇄ {names[p.playerId]}</Label>
              {(['batsForBoth', 'bowlsForBoth'] as const).map((k) => (
                <Chip
                  key={k}
                  label={k === 'batsForBoth' ? 'Bats for both' : 'Bowls for both'}
                  selected={p[k]}
                  onPress={() => flags({ ...commonFlags, [p.playerId]: { ...p, [k]: !p[k] } })}
                />
              ))}
              <Chip
                label={'Home team ' + names[p.homeTeamId]}
                onPress={() =>
                  flags({
                    ...commonFlags,
                    [p.playerId]: { ...p, homeTeamId: teams.find((id) => id !== p.homeTeamId)! },
                  })
                }
              />
            </Row>
          ))}
        </>
      )}
      {step === 3 && (
        <>
          <Field label="Overs per innings" value={overs} onChange={setOvers} />
          <Row>
            {['2', '5', '6', '10', '20'].map((v) => (
              <Chip
                key={v}
                label={v + ' overs'}
                selected={overs === v}
                onPress={() => setOvers(v)}
              />
            ))}
          </Row>
          <Label>Venue</Label>
          <Row>
            {configSchema.shape.venueType.options.map((v) => (
              <Chip key={v} label={v} selected={v === venue} onPress={() => setVenue(v)} />
            ))}
          </Row>
          <Label>Ball</Label>
          <Row>
            {configSchema.shape.ballType.options.map((v) => (
              <Chip key={v} label={v} selected={v === ball} onPress={() => setBall(v)} />
            ))}
          </Row>
          <Label>Rules</Label>
          <Row>
            {Object.entries(presets).map(([name, value]) => (
              <Chip
                key={name}
                label={name}
                selected={rules === value}
                onPress={() => setRules(value)}
              />
            ))}
            <Chip label="Edit rules" onPress={() => setEdit(true)} />
          </Row>
          <Sheet title="Match rules" visible={edit} onClose={() => setEdit(false)}>
            {Object.entries(rules).map(([key, value]) => {
              const label = key.replace(/([A-Z])/g, ' $1');
              if (typeof value === 'boolean')
                return (
                  <Chip
                    key={key}
                    label={label}
                    selected={value}
                    onPress={() => setRules({ ...rules, [key]: !value })}
                  />
                );
              if (typeof value === 'number' || value === null)
                return (
                  <Field
                    key={key}
                    label={label}
                    value={value?.toString() ?? ''}
                    onChange={(v) => setRules({ ...rules, [key]: v === '' ? null : Number(v) })}
                  />
                );
              return null;
            })}
            <CustomDismissals
              rules={rules.customDismissals}
              change={(customDismissals) => setRules({ ...rules, customDismissals })}
            />
            <Label>Tie breaker</Label>
            <Row>
              {rulesSchema.shape.tieBreaker.options.map((v) => (
                <Chip
                  key={v}
                  label={v}
                  selected={rules.tieBreaker === v}
                  onPress={() => setRules({ ...rules, tieBreaker: v })}
                />
              ))}
            </Row>
          </Sheet>
        </>
      )}
      {step === 4 && (
        <>
          <Label>Call for {names[teams[0]!]}</Label>
          <Row>
            {['Heads', 'Tails'].map((v) => (
              <Chip key={v} label={v} selected={v === call} onPress={() => setCall(v)} />
            ))}
            <Chip
              label="Flip coin"
              onPress={() => {
                const face = Math.random() < 0.5 ? 'Heads' : 'Tails';
                flip(face + ' ' + Date.now());
                win(face === call ? 0 : 1);
              }}
            />
          </Row>
          {coin && (
            <Animated.View entering={FlipInXDown} key={coin}>
              <Label title>{coin.split(' ')[0]}</Label>
            </Animated.View>
          )}
          <Label>Toss winner</Label>
          <Row>
            {teams.map((id, i) => (
              <Chip key={id} label={names[id]!} selected={winner === i} onPress={() => win(i)} />
            ))}
          </Row>
          <Row>
            {(['BAT', 'BOWL'] as const).map((d) => (
              <Chip key={d} label={d} selected={d === decision} onPress={() => decide(d)} />
            ))}
          </Row>
        </>
      )}
      {step === 5 && (
        <Openers
          match={preview}
          names={names}
          onStart={(p) =>
            guard(() => {
              startMatch(repo, config, teams.map((id) => names[id]).join(' vs '), toss, p);
              router.replace({ pathname: '/live', params: { id: matchId } });
            })
          }
        />
      )}
      {err && <Label>{err}</Label>}
      <Row>
        <Chip label="Back" onPress={() => (step === 0 ? router.back() : stepTo(step - 1))} />
        {step < 5 && <Chip label="Next" onPress={next} />}
      </Row>
    </Page>
  );
}
