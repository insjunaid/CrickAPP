import { expect, it } from 'vitest';
import {
  validate,
  eligibleBowlers,
  formatOvers,
  nrrBalls,
  liveSummary,
  nextPrompts,
  scorecard,
  result,
} from '../src';
import { Game, config, A, B, a, b, c, x, y, z, uid, wicket } from './helpers';
it('rule patches affect subsequent balls and protect innings geometry', () => {
  const g = new Game();
  g.ball({ delivery: 'WIDE' });
  g.add('RULES_CHANGED', { patch: { wideRuns: 2 } });
  g.ball({ delivery: 'WIDE' });
  expect(g.i.runs).toBe(3);
  for (const patch of [{ ballsPerOver: 5 }, { singleBatting: true }, { lastManStanding: true }])
    expect(validate(g.state, g.event('RULES_CHANGED', { patch })).ok).toBe(false);
});
it('rejects invalid players, prompts, teams and match transitions', () => {
  const g = new Game();
  const bad = [
    g.event('RETIRE', { batterId: c, kind: 'OUT' }),
    g.event('BATTER_IN', { batterId: c, end: 'STRIKER' }),
    g.event('NEW_OVER', { bowlerId: y }),
    g.event('CHANGE_BOWLER', { bowlerId: x }),
    g.event('SET_STRIKER', { strikerId: c }),
    g.event('SUB_FIELDER', { teamId: A, playerId: c }),
    g.event('ADD_PLAYER', { teamId: B, playerId: a }),
    g.event('TOSS', { winnerTeamId: A, decision: 'BAT' }),
    g.event('PENALTY', { toTeamId: uid(399), runs: 5 }),
    g.event('MATCH_END', { kind: 'CONCEDED' }),
    g.event('AWARD_OVERRIDE', { award: 'POTM', playerId: a }),
    g.event('BOWL_OUT_ATTEMPT', { teamId: B, bowlerId: x, hit: false }),
    g.event('CHANGE_OVERS', { oversPerInnings: 1, revisedTarget: 3 }),
  ];
  for (const e of bad) expect(validate(g.state, e).ok, e.type).toBe(false);
  const sub = uid(605);
  g.add('SUB_FIELDER', { teamId: B, playerId: sub, replacing: z });
  expect(eligibleBowlers(g.state).find((p) => p.playerId === z)?.reason).toBe('REPLACED');
  expect(
    validate(g.state, g.event('SUB_FIELDER', { teamId: B, playerId: uid(608), replacing: z })).ok,
  ).toBe(false);
  g.add('END_INNINGS', { reason: 'MANUAL' });
  expect(g.invalid({}).ok).toBe(false);
  for (const change of [{ strikerId: a }, { bowlerId: x }, { isSuperOver: true }])
    expect(
      validate(
        g.state,
        g.event('INNINGS_START', {
          battingTeamId: B,
          strikerId: x,
          nonStrikerId: y,
          bowlerId: a,
          ...change,
        }),
      ).ok,
    ).toBe(false);
});
it('rejects impossible dismissal and run combinations', () => {
  const g = new Game();
  for (const p of [
    { delivery: 'WIDE' as const, batRuns: 1 },
    { byes: 1, legByes: 1 },
    { batRuns: 1, byes: 2 },
    { wideRunsRan: 1 },
    { wicket: wicket('RUN_OUT') },
    { wicket: wicket('CAUGHT', b, { fielderId: y }) },
    { wicket: wicket('STUMPED') },
    { wicket: wicket('CAUGHT', a, { fielderId: y, isSubFielder: true }) },
    { wicket: wicket('BOWLED'), batRuns: 1 },
    { wicket: wicket('RUN_OUT', a, { end: 'STRIKER', fielderId: y, fielder2Id: y }) },
  ])
    expect(g.invalid(p).ok).toBe(false);
});
it('shows current run rate, projections, and last wicket in legal balls', () => {
  const g = new Game(config({ ballsPerOver: 4 }, 2));
  g.ball({ batRuns: 2 });
  expect(liveSummary(g.state)).toMatchObject({ crr: 8, projected: [16, 18, 20] });
  g.ball({ wicket: wicket('HIT_WICKET') });
  expect(scorecard(g.state)[0]?.batting[0]?.dismissal).toContain('hit wicket');
  expect(liveSummary(g.state)?.lastWicket?.runs).toBe(2);
  expect(nrrBalls(g.i)).toBe(2);
  expect(formatOvers(2, 4)).toBe('0.2');
});
it('only bowler gets a consecutive-over warning when quota allows', () => {
  const cfg = config({ singleBatting: true, ballsPerOver: 1 });
  cfg.teams[1].squad = [{ playerId: x }];
  const g = new Game(cfg);
  g.ball();
  expect(eligibleBowlers(g.state)[0]?.warning).toBe('BOWLER_CONSECUTIVE_OVER');
});
it('can end a match with no result before toss', () => {
  const g = new Game(config(), false);
  expect(eligibleBowlers(g.state)).toEqual([]);
  g.add('MATCH_END', { kind: 'NO_RESULT' });
  expect(nextPrompts(g.state)).toEqual(['MATCH_COMPLETE']);
  expect(result(g.state)?.kind).toBe('NO_RESULT');
});

it('formats result labels for each match ending', () => {
  const g = new Game(config({ ballsPerOver: 1 }, 1));
  expect(resultText(g.state)).toBeNull();
  g.ball({ batRuns: 4 });
  g.open(B, x, y, a);
  g.add('CHANGE_OVERS', { oversPerInnings: 1, revisedTarget: 2 });
  g.ball();
  expect(resultText(g.state, { [A]: 'Reds' })).toBe('Reds won by 1 run (revised target)');
  for (const kind of ['ABANDONED', 'NO_RESULT', 'CONCEDED'] as const) {
    const fresh = new Game();
    fresh.add('MATCH_END', kind === 'CONCEDED' ? { kind, winnerTeamId: A } : { kind });
    expect(resultText(fresh.state, { [A]: 'Reds' })).toBe(
      { ABANDONED: 'Abandoned', NO_RESULT: 'No result', CONCEDED: 'Reds won by concession' }[kind],
    );
  }
});
import { resultText } from '../src';
it('formats wins, ties, super overs and a bowl-out from the active result', () => {
  for (const mode of ['TIE', 'SUPER_OVER', 'BOWL_OUT'] as const) {
    const g = new Game(config({ ballsPerOver: 1, bowlOutAttempts: 1, tieBreaker: mode }, 1));
    g.ball();
    g.open(B, x, y, a);
    g.ball();
    if (mode === 'TIE') expect(resultText(g.state)).toBe('Tie');
    if (mode === 'SUPER_OVER') {
      g.open(B, x, y, a, true);
      g.ball();
      g.open(A, a, b, x, true);
      g.ball({ batRuns: 1 });
      expect(resultText(g.state)).toContain('won by 2 wickets (super over)');
    }
    if (mode === 'BOWL_OUT') {
      g.add('BOWL_OUT_ATTEMPT', { teamId: B, bowlerId: x, hit: true });
      g.add('BOWL_OUT_ATTEMPT', { teamId: A, bowlerId: a, hit: false });
      expect(resultText(g.state)).toBe(B + ' won the bowl-out');
    }
  }
});
it('rejects a repeated toss, quota change after completion and ineligible substitute', () => {
  const g = new Game();
  expect(validate(g.state, g.event('MATCH_END', { kind: 'NO_RESULT', winnerTeamId: A })).ok).toBe(
    false,
  );
  expect(
    validate(g.state, g.event('SUB_FIELDER', { teamId: B, playerId: uid(500), replacing: x })).ok,
  ).toBe(false);
  g.add('MATCH_END', { kind: 'CONCEDED', winnerTeamId: B });
  expect(
    validate(g.state, g.event('AWARD_OVERRIDE', { award: 'POTM', playerId: uid(880) })).ok,
  ).toBe(false);
  expect(validate(g.state, g.event('CHANGE_OVERS', { oversPerInnings: 1 })).ok).toBe(false);
});
