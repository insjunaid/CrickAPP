import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Orientation from 'expo-screen-orientation';
import * as Haptics from 'expo-haptics';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import {
  inningsPlan,
  contextBeforeBall,
  laterUndoTargets,
  available,
  canReturn,
  bowlers,
  commentary,
  liveSummary,
  nextPrompts,
  scorecard,
  resultText,
  historyTargets,
  eligibleFielders,
  allowedDismissals,
  awards,
  roster,
  type MatchState,
  type BallPayload,
} from 'engine';
import { useLocal } from '../src/db/client';
import { syncNow } from '../src/cloud/client';
import { setting, setSetting } from '../src/db/storage';
import { loadMatch, appendCommands, type Command } from '../src/db/matches';
import { useTheme } from '../src/theme/ThemeProvider';
import { RulesEditor } from '../src/components/RulesEditor';
import { Openers } from '../src/components/Openers';
import { Chip, Field, Label, Page, Row, Sheet } from '../src/components/Controls';
import { ScoreHeader, BallButton } from '../src/components/Scoring';
type Modifier = 'WD' | 'NB' | 'BYE' | 'LB' | '';
function ball(runs: number, mod: Modifier, source: string): BallPayload {
  const bye = mod === 'BYE' || (mod === 'NB' && source === 'BYE'),
    lb = mod === 'LB' || (mod === 'NB' && source === 'LB');
  return {
    delivery: mod === 'WD' ? 'WIDE' : mod === 'NB' ? 'NO_BALL' : 'LEGAL',
    batRuns: bye || lb || mod === 'WD' ? 0 : runs,
    byes: bye ? runs : 0,
    legByes: lb ? runs : 0,
    wideRunsRan: mod === 'WD' ? runs : 0,
    isBoundary: (runs === 4 || runs === 6) && mod !== 'WD' && !bye && !lb,
  };
}
export default function LiveRoute() {
  useFocusEffect(
    useCallback(() => {
      void Orientation.lockAsync(Orientation.OrientationLock.PORTRAIT_UP).catch(() => {});
      return () => {
        void Orientation.unlockAsync().catch(() => {});
      };
    }, []),
  );
  const { repo } = useLocal(),
    { id } = useLocalSearchParams<{ id: string }>();
  const [loaded] = useState(() => {
    try {
      return loadMatch(repo, id);
    } catch (e) {
      return String(e);
    }
  });
  return typeof loaded === 'string' ? (
    <Page>
      <Label>{loaded}</Label>
      <Chip label="Home" onPress={() => router.replace('/')} />
    </Page>
  ) : (
    <Live initial={loaded} />
  );
}
function Live({ initial }: { initial: MatchState }) {
  useKeepAwake();
  const { repo } = useLocal(),
    {
      theme: { colors },
    } = useTheme(),
    [state, setState] = useState(initial),
    latest = useRef(initial);
  const [sheet, open] = useState(''),
    [err, error] = useState(''),
    [mod, modify] = useState<Modifier>(''),
    [source, credit] = useState('BAT'),
    [qty, amount] = useState('0');
  const [kind, dismiss] = useState(''),
    [fielder, field] = useState(''),
    [out, wicket] = useState(''),
    [end, setEnd] = useState<'STRIKER' | 'NON_STRIKER'>('STRIKER'),
    [editing, edit] = useState('');
  const [rulesDraft, setRulesDraft] = useState(initial.match.config.rules),
    [targetDraft, setTargetDraft] = useState('');
  const [captureShots, setCapture] = useState(() => setting(repo.db, 'wagonCapture') === 'on'),
    [fieldSize, setFieldSize] = useState(260);
  const [toast, notify] = useState('');
  const [role, setRole] = useState(() =>
    setting(repo.db, 'scorer/' + initial.match.config.matchId),
  );
  useEffect(() => {
    const id = initial.match.config.matchId;
    const timer = setInterval(() => {
      const access = setting(repo.db, 'cloudOwner') ? setting(repo.db, 'scorer/' + id) : undefined;
      setRole(access);
      if (access === 'watch')
        void syncNow(repo)
          .then(() => {
            const fresh = loadMatch(repo, id);
            latest.current = fresh;
            setState(fresh);
          })
          .catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, [repo, initial.match.config.matchId]);
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => notify(''), 4000);
      return () => clearTimeout(timer);
    }
  }, [toast]);
  const m = state.match,
    i = m.innings.at(-1),
    s = liveSummary(state),
    prompts = nextPrompts(state),
    history = historyTargets(state),
    cards = scorecard(state),
    card = cards.at(-1);
  const [names] = useState(() =>
    Object.fromEntries(
      repo.db
        .all<{ id: string; name: string }>(
          'select id,name from players union all select id,name from teams',
        )
        .map((p) => [p.id, p.name]),
    ),
  );
  const outcome = resultText(state, names),
    note = commentary(state, names);
  const honors = outcome ? awards(state) : null;
  const potm = honors?.breakdown.find((p) => p.id === honors.winners.POTM);
  function commit(...cmds: Command[]) {
    try {
      const next = appendCommands(repo, latest.current, cmds);
      latest.current = next;
      setState(next);
      error('');
      const command = cmds.at(-1);
      const before = nextPrompts(state),
        after = nextPrompts(next);
      if (captureShots && command?.type === 'BALL' && command.payload.batRuns > 0)
        open('Shot location');
      else if (after.includes('NEED_NEW_BOWLER') && !before.includes('NEED_NEW_BOWLER'))
        open('Next bowler');
      else open('');
      if (after.includes('MATCH_COMPLETE') && !before.includes('MATCH_COMPLETE'))
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      else if (command?.type === 'BALL' && command.payload.wicket)
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      else if (command?.type !== 'BALL') void Haptics.selectionAsync();
      modify('');
      credit('BAT');
      edit('');
      notify(cmds.at(-1)?.type === 'BALL' ? (commentary(next, names).at(-1)?.text ?? 'Saved') : '');
    } catch (e) {
      error(e instanceof Error ? e.message : String(e));
    }
  }
  function record(p: BallPayload) {
    if (editing) {
      const cmd: Command = {
        type: 'EDIT_EVENT',
        payload: { targetEventId: editing, newPayload: p },
      };
      if (outcome) commit({ type: 'REOPEN_MATCH', payload: {} }, cmd);
      else commit(cmd);
    } else commit({ type: 'BALL', payload: p });
  }
  function close() {
    open('');
    error('');
    edit('');
  }
  function chooseEdit(id: string) {
    edit(id);
    modify('');
    credit('BAT');
    open('Replace delivery');
  }
  function undo() {
    if (history.undo) commit({ type: 'UNDO', payload: { targetEventId: history.undo } });
  }
  const active = !!i && !i.end && !outcome,
    canScore =
      active && !prompts.some((p) => p.startsWith('NEED') || p === 'RETURN_RETIRED_OR_END');
  const crease = [i?.striker, i?.nonStriker].filter((v): v is string => !!v);
  function mods() {
    return (
      <Row>
        {(['WD', 'NB', 'BYE', 'LB'] as const)
          .filter(
            (k) =>
              (k !== 'BYE' || m.config.rules.byesAllowed) &&
              (k !== 'LB' || m.config.rules.legByesAllowed),
          )
          .map((k) => (
            <Chip
              key={k}
              label={k}
              selected={mod === k}
              onPress={() => modify(k === mod ? '' : k)}
            />
          ))}
        {mod === 'NB' &&
          [
            'BAT',
            ...(m.config.rules.byesAllowed ? ['BYE'] : []),
            ...(m.config.rules.legByesAllowed ? ['LB'] : []),
          ].map((k) => (
            <Chip key={k} label={'Credit ' + k} selected={source === k} onPress={() => credit(k)} />
          ))}
      </Row>
    );
  }
  function runs() {
    return (
      <>
        {[
          [0, 1, 2],
          [3, 4, 6],
        ].map((row) => (
          <Row key={row[0]}>
            {row.map((n) => (
              <BallButton
                key={n}
                label={String(n)}
                boundary={n === 4 || n === 6}
                onPress={() => record(ball(n, mod, source))}
              />
            ))}
          </Row>
        ))}
      </>
    );
  }
  const opener = prompts.some((p) =>
    ['NEED_OPENERS', 'INNINGS_BREAK', 'SUPER_OVER_START'].includes(p),
  );
  const wicketMatch = useMemo(
    () => (editing ? (contextBeforeBall(state, editing) ?? m) : m),
    [state, editing, m],
  );
  const wicketInnings = wicketMatch.innings.at(-1);
  const needsFielder =
    wicketMatch.config.rules.customDismissals.find((d) => d.code === kind)?.needsFielder ??
    ['RUN_OUT', 'CAUGHT', 'STUMPED'].includes(kind);
  const bowlPicker = (mid: boolean) =>
    i &&
    bowlers(m, i, mid).map((b) => (
      <Chip
        key={b.playerId}
        label={
          names[b.playerId] +
          ' · ' +
          (card?.bowling.find((x) => x.id === b.playerId)?.overs ?? '0.0') +
          (b.reason || b.warning
            ? ' · ' + (b.reason ?? b.warning)!.toLowerCase().replaceAll('_', ' ')
            : '')
        }
        disabled={!b.eligible}
        onPress={() =>
          commit({ type: mid ? 'CHANGE_BOWLER' : 'NEW_OVER', payload: { bowlerId: b.playerId } })
        }
      />
    ));
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg, paddingHorizontal: 16 }}>
      {(role === 'fork' || role === 'watch') && (
        <Label>
          {role === 'fork'
            ? 'Scoring moved to another phone. Export this copy from Backup.'
            : 'Watching live. Use More to take over scoring.'}
        </Label>
      )}
      <ScoreHeader
        team={i ? (names[i.teamId] ?? 'Batting') : 'Openers'}
        score={s ? s.score + '/' + s.wickets : '—'}
        overs={s?.overs ?? '—'}
        onUndo={undo}
      />
      <Row>
        <Chip label="Home" onPress={() => router.replace('/')} />
        <Chip
          label="Redo"
          disabled={!history.redo}
          onPress={() => commit({ type: 'REDO', payload: { targetEventId: history.redo! } })}
        />
        <Chip label="More" onPress={() => open('More')} />
      </Row>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 8, paddingBottom: 40 }}
      >
        {!!err && !sheet && <Label>{err}</Label>}
        {outcome && (
          <>
            <Label title>{outcome}</Label>
            {potm && (
              <View style={{ padding: 16, backgroundColor: colors.surface, borderRadius: 16 }}>
                <Label muted>Player of the match</Label>
                <Label title>{names[potm.id]}</Label>
                <Label>
                  {potm.runs} runs · {potm.wickets} wickets · {potm.points.toFixed(1)} points
                </Label>
              </View>
            )}
            <Row>
              <Chip
                label="Full scorecard"
                onPress={() =>
                  router.push({
                    pathname: '/analysis',
                    params: { id: m.config.matchId, tab: 'Scorecard' },
                  })
                }
              />
              <Chip
                label="Match analysis"
                onPress={() =>
                  router.push({ pathname: '/analysis', params: { id: m.config.matchId } })
                }
              />
              <Chip
                label="Share result card"
                onPress={() =>
                  router.push({
                    pathname: '/analysis',
                    params: { id: m.config.matchId, tab: 'Share' },
                  })
                }
              />
            </Row>
            <Chip
              label="Rematch"
              onPress={() =>
                router.replace({ pathname: '/setup', params: { rematch: m.config.matchId } })
              }
            />
          </>
        )}
        {s && (
          <Label>
            CRR {s.crr?.toFixed(2) ?? '—'}
            {s.need !== null
              ? ' · Need ' + s.need + ' off ' + s.ballsLeft + ' · RRR ' + (s.rrr?.toFixed(2) ?? '—')
              : ''}
          </Label>
        )}
        {opener && (
          <>
            <Label title>{i ? 'Innings break' : 'Choose openers'}</Label>
            {inningsPlan(m).target !== null && (
              <Label>
                {names[i!.fieldingTeamId]} need {inningsPlan(m).target} off {inningsPlan(m).quota}{' '}
                balls
              </Label>
            )}
            <Openers
              match={m}
              names={names}
              onStart={(p) => commit({ type: 'INNINGS_START', payload: p })}
            />
          </>
        )}
        {i && prompts.includes('BOWL_OUT_ATTEMPT') && (
          <>
            <Label title>Bowl-out</Label>
            {[i.teamId, i.fieldingTeamId].map((teamId) => (
              <View key={teamId}>
                <Label>{names[teamId]}</Label>
                {roster(m, teamId, 'bowlsForBoth').map((bowlerId) => (
                  <Row key={bowlerId}>
                    <Label>{names[bowlerId]}</Label>
                    {[true, false].map((hit) => (
                      <Chip
                        key={String(hit)}
                        label={hit ? 'Hit' : 'Miss'}
                        onPress={() =>
                          commit({ type: 'BOWL_OUT_ATTEMPT', payload: { teamId, bowlerId, hit } })
                        }
                      />
                    ))}
                  </Row>
                ))}
              </View>
            ))}
          </>
        )}
        {active && i && (
          <>
            {m.config.rules.trialBall && !i.deliveries.length && (
              <Label>Trial ball · Start recording after the practice delivery.</Label>
            )}
            {crease.map((id) => {
              const b = card?.batting.find((x) => x.id === id);
              return (
                <Pressable
                  key={id}
                  accessibilityRole="button"
                  disabled={!i.nonStriker}
                  accessibilityLabel={'Swap strike · ' + names[id]}
                  onPress={() =>
                    commit({ type: 'SET_STRIKER', payload: { strikerId: i.nonStriker! } })
                  }
                >
                  <Label singleLine>
                    {names[id]}
                    {id === i.striker ? ' *' : ''} {b?.runs} ({b?.balls}) · 4s {b?.fours} · 6s{' '}
                    {b?.sixes}
                  </Label>
                </Pressable>
              );
            })}
            <Label>
              Bowler · {names[i.bowler]}{' '}
              {card?.bowling
                .filter((b) => b.id === i.bowler)
                .map((b) => [b.overs, b.maidens, b.runs, b.wickets].join('-'))
                .join('') || '0.0-0-0-0'}
            </Label>
            <Row>
              <Label>This over</Label>
              {s?.thisOver.length ? (
                i.deliveries
                  .slice(-s.thisOver.length)
                  .map((d) => (
                    <Chip
                      key={d.id}
                      label={d.label === '0' ? '•' : d.label}
                      onLongPress={() => chooseEdit(d.id)}
                      onPress={() => chooseEdit(d.id)}
                      accessibilityLabel={'Edit ball ' + d.over + '.' + d.ball}
                    />
                  ))
              ) : (
                <Label>—</Label>
              )}
            </Row>
            {s?.freeHit && <Label title>FREE HIT</Label>}
            {(prompts.includes('NEED_NEW_BATTER') || prompts.includes('RETURN_RETIRED_OR_END')) && (
              <>
                <Label>Next batter</Label>
                {[
                  ...i.batting.filter((b) => canReturn(m, i, b.id)).map((b) => b.id),
                  ...available(m, i),
                ].map((id) => (
                  <Chip
                    key={id}
                    label={(canReturn(m, i, id) ? 'Return ' : '') + names[id]}
                    onPress={() =>
                      commit({
                        type: canReturn(m, i, id) ? 'RETURN_BATTER' : 'BATTER_IN',
                        payload: { batterId: id, end: i.striker ? 'NON_STRIKER' : 'STRIKER' },
                      })
                    }
                  />
                ))}
              </>
            )}
            {prompts.includes('NEED_NEW_BOWLER') && (
              <>
                <Label>Next bowler</Label>
                {bowlPicker(false)}
              </>
            )}
            {prompts.includes('RETIRE_SUGGESTED') && (
              <Chip label="Retirement threshold reached" onPress={() => open('Retire')} />
            )}
            {canScore && (
              <>
                {runs()}
                {mods()}
                <Row>
                  <Chip
                    label="5+"
                    onPress={() => {
                      amount('5');
                      open('Custom runs');
                    }}
                  />
                  <Chip
                    label="OUT"
                    onPress={() => {
                      dismiss('');
                      field('');
                      amount('0');
                      wicket(i.striker!);
                      setEnd('STRIKER');
                      open('Wicket');
                    }}
                  />
                </Row>
              </>
            )}
          </>
        )}
        {!!toast && (
          <Row>
            <Label muted>{toast}</Label>
            <Chip label="Undo delivery" onPress={undo} />
          </Row>
        )}
      </ScrollView>
      <Sheet title={sheet} visible={!!sheet} onClose={close}>
        {!!err && <Label>{err}</Label>}
        {!!err && !!editing && laterUndoTargets(state, editing).length > 0 && (
          <Chip
            label="Undo everything after this ball"
            onPress={() =>
              commit(
                ...laterUndoTargets(state, editing).map((targetEventId) => ({
                  type: 'UNDO' as const,
                  payload: { targetEventId },
                })),
              )
            }
          />
        )}
        {sheet === 'More' && (
          <>
            <Chip
              label="Live link and scorer handover"
              onPress={() => {
                close();
                router.push({ pathname: '/account', params: { match: m.config.matchId } });
              }}
            />
            <Chip
              label="Match analysis"
              onPress={() => {
                close();
                router.push({ pathname: '/analysis', params: { id: m.config.matchId } });
              }}
            />
            {[
              'Scorecard',
              'Edit ball',
              ...(active
                ? [
                    'Retire',
                    'Penalty',
                    'Change bowler',
                    'Match settings',
                    'End innings',
                    'End match',
                  ]
                : []),
            ].map((v) => (
              <Chip
                key={v}
                label={v}
                onPress={() => {
                  amount(String(m.config.oversPerInnings));
                  setTargetDraft('');
                  setRulesDraft(m.config.rules);
                  open(v);
                }}
              />
            ))}
            {active && i?.nonStriker && (
              <Chip
                label="Swap strike"
                onPress={() =>
                  commit({ type: 'SET_STRIKER', payload: { strikerId: i.nonStriker! } })
                }
              />
            )}
          </>
        )}
        {sheet === 'Scorecard' &&
          cards.map((c, index) => (
            <View key={index}>
              <Label title>
                {names[c.teamId]} {c.runs}/{c.wickets} ({c.overs})
              </Label>
              {c.batting.map((b) => (
                <Label key={b.id}>
                  {names[b.id]} · {b.runs} ({b.balls})
                </Label>
              ))}
              {c.bowling.map((b) => (
                <Label key={b.id}>
                  {names[b.id]} · {b.overs}-{b.maidens}-{b.runs}-{b.wickets}
                </Label>
              ))}
            </View>
          ))}
        {sheet === 'Edit ball' &&
          note
            .slice()
            .reverse()
            .map((n) => (
              <Chip key={n.eventId} label={n.text} onPress={() => chooseEdit(n.eventId)} />
            ))}
        {sheet === 'Replace delivery' && (
          <>
            {mods()}
            {runs()}
            <Chip
              label="5+"
              onPress={() => {
                amount('5');
                open('Custom runs');
              }}
            />
            <Chip
              label="OUT"
              onPress={() => {
                dismiss('');
                field('');
                amount('0');
                wicket(wicketInnings?.striker ?? '');
                setEnd('STRIKER');
                open('Wicket');
              }}
            />
          </>
        )}
        {sheet === 'Custom runs' && (
          <>
            <Field label="Runs" value={qty} onChange={amount} />
            <Chip label="Record runs" onPress={() => record(ball(Number(qty), mod, source))} />
          </>
        )}
        {sheet === 'Wicket' && wicketInnings && (
          <>
            <Row>
              {allowedDismissals(wicketMatch, wicketInnings, ball(0, mod, source).delivery).map(
                (k) => (
                  <Chip
                    key={k}
                    label={m.config.rules.customDismissals.find((d) => d.code === k)?.label ?? k}
                    selected={kind === k}
                    onPress={() => {
                      dismiss(k);
                      field('');
                      wicket(wicketInnings.striker!);
                    }}
                  />
                ),
              )}
            </Row>
            {needsFielder && (
              <>
                <Label>Fielder</Label>
                <Row>
                  {eligibleFielders(wicketMatch, wicketInnings).map((id) => (
                    <Chip
                      key={id}
                      label={names[id] ?? id}
                      selected={fielder === id}
                      onPress={() => field(id)}
                    />
                  ))}
                </Row>
              </>
            )}
            {['RUN_OUT', 'OBSTRUCTING'].includes(kind) && (
              <>
                <Label>Dismissed batter</Label>
                <Row>
                  {[wicketInnings.striker, wicketInnings.nonStriker]
                    .filter((id): id is string => !!id)
                    .map((id) => (
                      <Chip
                        key={id}
                        label={names[id] ?? id}
                        selected={out === id}
                        onPress={() => wicket(id)}
                      />
                    ))}
                </Row>
                <Label>Broken end</Label>
                <Row>
                  {(['STRIKER', 'NON_STRIKER'] as const).map((e) => (
                    <Chip key={e} label={e} selected={end === e} onPress={() => setEnd(e)} />
                  ))}
                </Row>
                <Field label="Runs completed" value={qty} onChange={amount} />
              </>
            )}
            <Chip
              label="Record wicket"
              disabled={!kind || (needsFielder && !fielder)}
              onPress={() =>
                record({
                  ...ball(Number(qty), mod, source),
                  isBoundary: false,
                  wicket: {
                    kind,
                    outBatterId: out,
                    ...(needsFielder ? { fielderId: fielder } : {}),
                    ...(kind === 'RUN_OUT' ? { end } : {}),
                  },
                })
              }
            />
          </>
        )}
        {sheet === 'Next bowler' && (
          <>
            <Chip label="Undo" onPress={undo} />
            {bowlPicker(false)}
          </>
        )}
        {sheet === 'Change bowler' && bowlPicker(true)}
        {sheet === 'Penalty' &&
          m.config.teams.map((t) => (
            <Chip
              key={t.teamId}
              label={'Award ' + m.config.rules.penaltyRunsValue + ' to ' + names[t.teamId]}
              onPress={() =>
                commit({
                  type: 'PENALTY',
                  payload: { toTeamId: t.teamId, runs: m.config.rules.penaltyRunsValue },
                })
              }
            />
          ))}
        {sheet === 'Retire' &&
          crease.map((batterId) => (
            <View key={batterId}>
              <Label>{names[batterId]}</Label>
              {(['HURT', 'NOT_OUT_RULE', 'OUT'] as const).map((k) => (
                <Chip
                  key={k}
                  label={k}
                  onPress={() => {
                    const save = () => commit({ type: 'RETIRE', payload: { batterId, kind: k } });
                    if (k === 'OUT')
                      Alert.alert('Retire out?', names[batterId], [
                        { text: 'Cancel' },
                        { text: 'Retire out', onPress: save },
                      ]);
                    else save();
                  }}
                />
              ))}
            </View>
          ))}
        {sheet === 'End innings' && (
          <Chip
            label="End this innings"
            onPress={() => commit({ type: 'END_INNINGS', payload: { reason: 'MANUAL' } })}
          />
        )}
        {sheet === 'End match' && (
          <Chip
            label="Confirm abandoned match"
            onPress={() => commit({ type: 'MATCH_END', payload: { kind: 'ABANDONED' } })}
          />
        )}
        {sheet === 'Shot location' && (
          <>
            <Label>Tap where the ball went</Label>
            <Pressable
              accessible
              accessibilityRole="button"
              accessibilityLabel="Shot location on field"
              onLayout={(e) => setFieldSize(e.nativeEvent.layout.width)}
              onPress={(e) => {
                const delivery = latest.current.match.innings.at(-1)?.deliveries.at(-1);
                if (!delivery) return;
                const point = (px: number) => Math.max(0, Math.min(1, px / fieldSize));
                const cmd: Command = {
                  type: 'EDIT_EVENT',
                  payload: {
                    targetEventId: delivery.id,
                    newPayload: {
                      ...delivery.payload,
                      shot: {
                        x: point(e.nativeEvent.locationX),
                        y: point(e.nativeEvent.locationY),
                      },
                    },
                  },
                };
                if (outcome) commit({ type: 'REOPEN_MATCH', payload: {} }, cmd);
                else commit(cmd);
              }}
              style={{
                width: '90%',
                aspectRatio: 1,
                alignSelf: 'center',
                borderRadius: 999,
                borderWidth: 3,
                borderColor: colors.primary,
                backgroundColor: colors.surfaceRaised,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <View
                pointerEvents="none"
                style={{ width: 12, height: 42, backgroundColor: colors.textMuted }}
              />
            </Pressable>
            <Chip label="Skip location" onPress={close} />
          </>
        )}
        {sheet === 'Match settings' && (
          <>
            <Field label="Overs per innings" value={qty} onChange={amount} />
            {i?.target != null && (
              <Field
                label="Revised target (optional)"
                value={targetDraft}
                onChange={setTargetDraft}
              />
            )}
            <Chip
              label="Capture wagon-wheel locations"
              selected={captureShots}
              onPress={() => {
                setSetting(repo.db, 'wagonCapture', captureShots ? 'off' : 'on');
                setCapture(!captureShots);
              }}
            />
            <RulesEditor rules={rulesDraft} change={setRulesDraft} />
            <Chip
              label="Save settings"
              onPress={() => {
                const commands: Command[] = [];
                const patch = Object.fromEntries(
                  Object.entries(rulesDraft).filter(
                    ([k, v]) =>
                      JSON.stringify(m.config.rules[k as keyof typeof rulesDraft]) !==
                      JSON.stringify(v),
                  ),
                );
                if (Object.keys(patch).length)
                  commands.push({ type: 'RULES_CHANGED', payload: { patch } });
                if (Number(qty) !== m.config.oversPerInnings || targetDraft.trim())
                  commands.push({
                    type: 'CHANGE_OVERS',
                    payload: {
                      oversPerInnings: Number(qty),
                      ...(targetDraft.trim() ? { revisedTarget: Number(targetDraft) } : {}),
                    },
                  });
                if (commands.length) commit(...commands);
                else close();
              }}
            />
          </>
        )}
      </Sheet>
    </SafeAreaView>
  );
}
