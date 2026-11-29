import { expect, it } from 'vitest';
import {
  applyEvent,
  awards,
  eligibleBowlers,
  eligibleFielders,
  formatOvers,
  GULLY,
  liveSummary,
  nextPrompts,
  nrrBalls,
  performances,
  replay,
  result,
  scorecard,
  validate,
} from '../src';
import { A, B, a, b, c, d, x, y, config, Game, uid, wicket } from './helpers';
it('EC-041 uneven teams have distinct all-out thresholds', () => {
  const cfg = config();
  cfg.teams.forEach((t, k) => {
    t.squad = Array.from({ length: 7 + k }, (_, j) => ({ playerId: uid(30 + 20 * k + j) }));
  });
  const g = new Game(cfg, false);
  g.add('TOSS', { winnerTeamId: A, decision: 'BAT' });
  g.open(A, uid(30), uid(31), uid(50));
  expect(g.i.maxWickets).toBe(6);
  g.add('END_INNINGS', { reason: 'DECLARED' });
  g.open(B, uid(50), uid(51), uid(30));
  expect(g.i.maxWickets).toBe(7);
});
function common() {
  const cfg = config();
  cfg.teams[1].squad.push({ playerId: a }, { playerId: b });
  cfg.commonPlayers = [a, b].map((playerId) => ({
    playerId,
    homeTeamId: A,
    batsForBoth: true,
    bowlsForBoth: true,
  }));
  return cfg;
}
it('EC-042 common batter has two team-tagged innings in one match', () => {
  const g = new Game(common());
  g.ball({ batRuns: 4 });
  g.add('END_INNINGS', { reason: 'MANUAL' });
  g.open(B, a, y, c);
  g.ball({ batRuns: 2 });
  const rows = performances(g.state).filter((p) => p.playerId === a && p.bat);
  expect(rows.map((p) => [p.teamId, p.bat?.runs])).toEqual([
    [A, 4],
    [B, 2],
  ]);
  expect(new Set(rows.map((p) => p.matchId)).size).toBe(1);
});
it('EC-043 common bowler can bowl for each side independently', () => {
  const cfg = common(),
    g = new Game(cfg, false);
  g.add('TOSS', { winnerTeamId: A, decision: 'BAT' });
  g.open(A, c, d, a);
  g.ball();
  g.add('END_INNINGS', { reason: 'MANUAL' });
  g.open(B, x, y, a);
  g.ball();
  expect(g.state.match.innings.map((i) => i.bowling[0]?.id)).toEqual([a, a]);
});
it('EC-044 exclude both active batters from bowling and fielding', () => {
  const g = new Game(common());
  expect(
    eligibleBowlers(g.state)
      .filter((p) => !p.eligible)
      .map((p) => p.playerId),
  ).toEqual([a, b]);
  expect(eligibleFielders(g.state.match, g.i)).not.toContain(a);
  expect(g.invalid({ wicket: wicket('CAUGHT', a, { fielderId: b }) }).ok).toBe(false);
});
it('EC-045 common-player switches apply per player and discipline', () => {
  const cfg = common();
  cfg.commonPlayers[0]!.batsForBoth = false;
  cfg.commonPlayers[1]!.bowlsForBoth = false;
  const g = new Game(cfg);
  expect(eligibleBowlers(g.state).map((p) => p.playerId)).not.toContain(b);
  g.add('END_INNINGS', { reason: 'MANUAL' });
  g.open(B, x, y, c);
  expect(g.i.battingSquad).toContain(b);
  expect(g.i.battingSquad).not.toContain(a);
});
it('EC-046 last man stands and can be run out at the far end', () => {
  const cfg = config(GULLY);
  cfg.teams[0].squad = cfg.teams[0].squad.slice(0, 2);
  const g = new Game(cfg);
  g.ball({ wicket: wicket('BOWLED') });
  g.ball({ batRuns: 1 });
  expect(g.i).toMatchObject({ striker: b, nonStriker: null, end: null });
  g.ball({ wicket: wicket('RUN_OUT', b, { end: 'NON_STRIKER', fielderId: y }) });
  expect(g.i.end).toBe('ALL_OUT');
});
it('EC-047 single batting has one end throughout', () => {
  const g = new Game(config({ singleBatting: true, ballsPerOver: 1 }));
  g.ball({ batRuns: 1 });
  expect(g.i).toMatchObject({ striker: a, nonStriker: null, maxWickets: 4 });
  g.add('NEW_OVER', { bowlerId: y });
  g.ball({ wicket: wicket('BOWLED') });
  expect(nextPrompts(g.state)).toContain('NEED_NEW_BATTER');
});
it('EC-048 late arrivals increase current batting quota and fielding choices', () => {
  const g = new Game();
  g.add('ADD_PLAYER', { teamId: A, playerId: uid(700) });
  g.add('ADD_PLAYER', { teamId: B, playerId: uid(701) });
  expect(g.i.maxWickets).toBe(4);
  expect(eligibleFielders(g.state.match, g.i)).toContain(uid(701));
  g.ball({ wicket: wicket('BOWLED') });
  g.add('BATTER_IN', { batterId: uid(700), end: 'STRIKER' });
  expect(g.i.striker).toBe(uid(700));
});
it('EC-049 overlap requires explicit common player', () => {
  const cfg = common();
  cfg.commonPlayers = [];
  expect(replay(cfg, [])).toMatchObject({ ok: false, code: 'INVALID_CONFIG' });
});
it('EC-051 identities remain separate with identical display names', () => {
  const g = new Game();
  g.ball({ batRuns: 1 });
  g.ball({ batRuns: 2 });
  const names = { [a]: 'Ravi', [b]: 'Ravi' };
  expect(g.i.batting.map((p) => [names[p.id], p.runs])).toEqual([
    ['Ravi', 1],
    ['Ravi', 2],
  ]);
});
it('EC-052 one-a-side requires single batting', () => {
  const cfg = config();
  cfg.teams.forEach((t) => (t.squad = t.squad.slice(0, 1)));
  expect(replay(cfg, []).ok).toBe(false);
  cfg.rules.singleBatting = true;
  const g = new Game(cfg);
  g.ball({ wicket: wicket('BOWLED') });
  expect(g.i.end).toBe('ALL_OUT');
});
it('EC-053 exhausted quota is an explicit warned gully fallback', () => {
  const cfg = config({
    ...GULLY,
    ballsPerOver: 1,
    maxOversPerBowler: 1,
    singleBatting: true,
    allowConsecutiveOvers: false,
  });
  cfg.teams[1].squad = [{ playerId: x }];
  const g = new Game(cfg);
  g.ball();
  expect(eligibleBowlers(g.state)[0]).toMatchObject({ eligible: true, warning: 'BOWLER_QUOTA' });
  g.add('NEW_OVER', { bowlerId: x });
  g.ball();
  expect(g.i.balls).toBe(2);
});
it('EC-054 injury splits the over and prevents maiden credit', () => {
  const g = new Game(config({ ballsPerOver: 2 }));
  g.ball();
  g.add('CHANGE_BOWLER', { bowlerId: y, reason: 'INJURY' });
  g.ball();
  expect(g.i.bowling.map((b) => [b.balls, b.maidens])).toEqual([
    [1, 0],
    [1, 0],
  ]);
});
it.each([5, 8])('EC-055 match economy uses %i-ball overs, career uses six', (bpo) => {
  const g = new Game(config({ ballsPerOver: bpo }));
  g.ball({ batRuns: 2 });
  expect(scorecard(g.state)[0]?.bowling[0]?.economy).toBe(2 * bpo);
  expect(performances(g.state).find((p) => p.bowl)?.careerEconomy).toBe(12);
  expect(formatOvers(2 * bpo + 4, bpo)).toBe('2.4');
});
it('EC-056 revised target determines defending margin', () => {
  const g = new Game();
  g.ball({ batRuns: 12 });
  g.add('END_INNINGS', { reason: 'MANUAL' });
  g.open(B, x, y, a);
  g.ball({ batRuns: 2 });
  g.add('CHANGE_OVERS', { oversPerInnings: 1, revisedTarget: 8 });
  g.add('END_INNINGS', { reason: 'MANUAL' });
  expect(result(g.state)).toMatchObject({
    kind: 'RUNS',
    winnerTeamId: A,
    margin: 5,
    revised: true,
  });
});
it('EC-057 cannot reduce quota below balls already bowled', () => {
  const g = new Game(config({ ballsPerOver: 1 }));
  g.ball();
  g.add('NEW_OVER', { bowlerId: y });
  g.ball();
  expect(validate(g.state, g.event('CHANGE_OVERS', { oversPerInnings: 1 }))).toMatchObject({
    code: 'QUOTA',
  });
});
it('EC-058 per-bowler quota is enforced in legal balls', () => {
  const g = new Game(config({ ballsPerOver: 1, maxOversPerBowler: 1 }, 5));
  g.ball();
  expect(eligibleBowlers(g.state).find((p) => p.playerId === x)).toMatchObject({
    eligible: false,
    reason: 'BOWLER_QUOTA',
  });
  expect(validate(g.state, g.event('NEW_OVER', { bowlerId: x })).ok).toBe(false);
});
function tie(mode: 'SUPER_OVER' | 'SUPER_OVER_REPEAT' | 'TIE' | 'BOWL_OUT') {
  const g = new Game(config({ ballsPerOver: 1, tieBreaker: mode }, 1));
  g.ball();
  g.open(B, x, y, a);
  g.ball();
  return g;
}
it('EC-059 super-over rows isolated from default career totals', () => {
  const g = tie('SUPER_OVER');
  expect(nextPrompts(g.state)).toEqual(['SUPER_OVER_START']);
  g.open(B, x, y, a, true);
  g.ball({ batRuns: 2 });
  g.open(A, a, b, x, true);
  g.ball();
  expect(result(g.state)).toMatchObject({ kind: 'RUNS', superOver: true, winnerTeamId: B });
  expect(performances(g.state).some((p) => p.superOver)).toBe(false);
  expect(performances(g.state, true).some((p) => p.superOver)).toBe(true);
});
it.each(['SUPER_OVER', 'SUPER_OVER_REPEAT'] as const)('EC-060 tied super over under %s', (mode) => {
  const g = tie(mode);
  g.open(B, x, y, a, true);
  g.ball();
  g.open(A, a, b, x, true);
  g.ball();
  if (mode === 'SUPER_OVER_REPEAT') {
    expect(result(g.state)).toBeNull();
    g.open(A, a, b, x, true);
    expect(g.i.superOver).toBe(true);
  } else expect(result(g.state)?.kind).toBe('TIE');
});
it.each(['WIDE', 'NO_BALL'] as const)('EC-061 chase wins on %s', (delivery) => {
  const g = new Game(config({}, 1));
  g.add('END_INNINGS', { reason: 'DECLARED' });
  g.open(B, x, y, a);
  g.ball({ delivery });
  expect(result(g.state)).toMatchObject({
    kind: 'WICKETS',
    winnerTeamId: B,
    margin: 3,
    ballsLeft: 6,
  });
});
it('EC-062 winning ball suppresses bowler prompt', () => {
  const g = new Game(config({ ballsPerOver: 1 }, 2));
  g.add('END_INNINGS', { reason: 'MANUAL' });
  g.open(B, x, y, a);
  g.ball({ batRuns: 4, isBoundary: true });
  expect(nextPrompts(g.state)).toEqual(['MATCH_COMPLETE']);
  expect(liveSummary(g.state)).toMatchObject({ need: 0, ballsLeft: 1 });
  expect(g.invalid({}).ok).toBe(false);
});
it('EC-063 all-out NRR uses full quota', () => {
  const cfg = config();
  cfg.teams[0].squad = cfg.teams[0].squad.slice(0, 2);
  const g = new Game(cfg);
  g.ball({ wicket: wicket('BOWLED') });
  expect(nrrBalls(g.i)).toBe(120);
  expect(g.i.balls).toBe(1);
});
it('EC-064 abandoned before first ball excludes performance rows', () => {
  const g = new Game();
  g.add('MATCH_END', { kind: 'ABANDONED' });
  expect(result(g.state)?.kind).toBe('ABANDONED');
  expect(performances(g.state)).toEqual([]);
});
it('EC-065 concession retains figures and overrides winner', () => {
  const g = new Game();
  g.ball({ batRuns: 4 });
  g.add('MATCH_END', { kind: 'CONCEDED', winnerTeamId: A });
  expect(result(g.state)).toMatchObject({ kind: 'CONCEDED', winnerTeamId: A });
  expect(performances(g.state).find((p) => p.playerId === a)?.bat?.runs).toBe(4);
  g.add('AWARD_OVERRIDE', { award: 'POTM', playerId: c });
  expect(awards(g.state).winners.POTM).toBe(c);
});
it('bowl-out alternates teams and requires a matched sudden-death pair', () => {
  const g = tie('BOWL_OUT');
  expect(nextPrompts(g.state)).toEqual(['BOWL_OUT_ATTEMPT']);
  for (let k = 0; k < 5; k++) {
    g.add('BOWL_OUT_ATTEMPT', { teamId: B, bowlerId: x, hit: true });
    g.add('BOWL_OUT_ATTEMPT', { teamId: A, bowlerId: a, hit: true });
  }
  g.add('BOWL_OUT_ATTEMPT', { teamId: B, bowlerId: x, hit: true });
  expect(result(g.state)).toBeNull();
  g.add('BOWL_OUT_ATTEMPT', { teamId: A, bowlerId: a, hit: false });
  expect(result(g.state)).toMatchObject({ kind: 'BOWL_OUT', winnerTeamId: B, margin: 1 });
});
it('a timed-out incoming batter consumes a wicket and zero balls', () => {
  const g = new Game();
  g.ball({ wicket: wicket('BOWLED') });
  g.add('DISMISS_WITHOUT_DELIVERY', { batterId: c, end: 'STRIKER', kind: 'TIMED_OUT' });
  expect(g.i).toMatchObject({ balls: 1, wickets: 2 });
  expect(g.i.batting.at(-1)).toMatchObject({ balls: 0, dismissal: 'timed out' });
});
it('single-batting format and standalone super-over format enforce their setup', () => {
  const cfg = config();
  cfg.format = 'SINGLE_BATTING';
  expect(replay(cfg, []).ok).toBe(false);
  cfg.format = 'SUPER_OVER_ONLY';
  const g = new Game(cfg);
  expect(g.i).toMatchObject({ superOver: true, quota: 6, maxWickets: 2 });
  expect(applyEvent(g.state, g.event('CHANGE_OVERS', { oversPerInnings: 2 })).ok).toBe(false);
});

it('awards a particular recorded stand and replays legacy player-only nominations', () => {
  const g = new Game();
  g.ball({ batRuns: 2 });
  g.add('MATCH_END', { kind: 'CONCEDED', winnerTeamId: A });
  const partnership = { innings: 0, stand: 0 };
  g.add('AWARD_OVERRIDE', { award: 'BEST_PARTNERSHIP', playerId: a, partnership });
  expect(awards(g.state).winners.BEST_PARTNERSHIP).toEqual([a, b]);
  for (const invalid of [
    { award: 'POTM' as const, playerId: a, partnership },
    { award: 'BEST_PARTNERSHIP' as const, playerId: x, partnership },
    { award: 'BEST_PARTNERSHIP' as const, playerId: a, partnership: { innings: 8, stand: 0 } },
  ]) {
    expect(() => g.add('AWARD_OVERRIDE', invalid)).toThrow();
  }
  g.add('AWARD_OVERRIDE', { award: 'BEST_PARTNERSHIP', playerId: b });
  expect(awards(g.state).winners.BEST_PARTNERSHIP).toBe(b);
});
