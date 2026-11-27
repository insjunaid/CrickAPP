import { expect, it } from 'vitest';
import {
  allowedDismissals,
  analysis,
  commentary,
  liveSummary,
  nextPrompts,
  performances,
  scorecard,
} from '../src';
import { a, b, c, d, x, y, z, A, B, uid, config, Game, wicket } from './helpers';
it('EC-013 ordinary wide', () => {
  const g = new Game();
  g.ball({ delivery: 'WIDE' });
  expect(g.i).toMatchObject({
    balls: 0,
    runs: 1,
    extras: { w: 1 },
    batting: [{ balls: 0 }, { balls: 0 }],
  });
});
it('EC-014 wide and two completed', () => {
  const g = new Game();
  g.ball({ delivery: 'WIDE', wideRunsRan: 2 });
  expect(g.i).toMatchObject({ runs: 3, striker: a, bowling: [{ conceded: 3 }] });
});
it('EC-015 boundary wide leaves strike', () => {
  const g = new Game();
  g.ball({ delivery: 'WIDE', wideRunsRan: 4, isBoundary: true });
  expect(g.i).toMatchObject({ runs: 5, striker: a });
});
it('EC-016 no-ball six', () => {
  const g = new Game();
  g.ball({ delivery: 'NO_BALL', batRuns: 6, isBoundary: true, shot: { x: 0.2, y: 0.8 } });
  expect(g.i).toMatchObject({ balls: 0, runs: 7, freeHit: true, extras: { nb: 1 } });
  expect(g.i.batting[0]).toMatchObject({ runs: 6, balls: 1, sixes: 1 });
  expect(commentary(g.state, { [a]: 'Adan', [x]: 'Ravi' })[0]?.text).toBe('0.1 Ravi to Adan, SIX!');
  expect(analysis(g.state)[0]?.wagon).toEqual([{ batter: a, runs: 6, x: 0.2, y: 0.8 }]);
});
it('EC-017 wide stumping', () => {
  const g = new Game();
  g.ball({ delivery: 'WIDE', wicket: wicket('STUMPED', a, { fielderId: y }) });
  expect(g.i).toMatchObject({
    wickets: 1,
    runs: 1,
    balls: 0,
    bowling: [{ wickets: 1 }],
    fielding: [{ id: y, kind: 'STUMPING' }],
  });
});
it('EC-018 no-ball bowled is invalid', () => {
  expect(new Game().invalid({ delivery: 'NO_BALL', wicket: wicket('BOWLED') })).toMatchObject({
    ok: false,
    code: 'INVALID_DELIVERY',
  });
});
it('EC-019 no-ball run out with one completed', () => {
  const g = new Game();
  g.ball({
    delivery: 'NO_BALL',
    batRuns: 1,
    wicket: wicket('RUN_OUT', a, { end: 'NON_STRIKER', fielderId: y }),
  });
  expect(g.i).toMatchObject({ runs: 2, wickets: 1, striker: b, bowling: [{ wickets: 0 }] });
});
it('EC-020 no-ball and two byes', () => {
  const g = new Game();
  g.ball({ delivery: 'NO_BALL', byes: 2 });
  expect(g.i).toMatchObject({ runs: 3, extras: { b: 2, nb: 1 }, bowling: [{ conceded: 1 }] });
});
it('EC-021 illegal free-hit deliveries carry protection forward', () => {
  const g = new Game();
  g.ball({ delivery: 'NO_BALL' });
  expect(g.invalid({ delivery: 'WIDE', wicket: wicket('STUMPED', a, { fielderId: y }) }).ok).toBe(
    false,
  );
  g.ball({ delivery: 'WIDE' });
  expect(g.i.freeHit).toBe(true);
  g.ball();
  expect(g.i.freeHit).toBe(false);
});
it('EC-022 free hit caught rejected, run out allowed', () => {
  const g = new Game();
  g.ball({ delivery: 'NO_BALL' });
  expect(g.invalid({ wicket: wicket('CAUGHT', a, { fielderId: y }) }).ok).toBe(false);
  g.ball({ wicket: wicket('RUN_OUT', a, { fielderId: y, end: 'STRIKER' }) });
  expect(g.i.wickets).toBe(1);
});
it('EC-023 overthrow uses physical runs for ends', () => {
  const g = new Game();
  g.ball({ batRuns: 5, completedRuns: 1, isBoundary: true });
  expect(g.i.striker).toBe(b);
  expect(g.i.batting[0]).toMatchObject({ runs: 5, fours: 0 });
});
it('EC-024 boundary byes', () => {
  const g = new Game();
  g.ball({ byes: 4, isBoundary: true });
  expect(g.i.batting[0]).toMatchObject({ balls: 1, runs: 0, fours: 0 });
  expect(g.i.extras.b).toBe(4);
});
it('EC-025 counting wides consume quota but no ball faced', () => {
  const g = new Game(config({ wideRebowl: false }));
  g.ball({ delivery: 'WIDE' });
  expect(g.i.balls).toBe(1);
  expect(g.i.batting[0]?.balls).toBe(0);
});
it('EC-026 zero-run wide remains in the over', () => {
  const g = new Game(config({ wideRuns: 0 }));
  g.ball({ delivery: 'WIDE' });
  expect(liveSummary(g.state)).toMatchObject({ score: 0, thisOver: ['0wd'] });
});
it('EC-027 penalties carry into a chase and can raise its target', () => {
  const g = new Game();
  g.add('PENALTY', { toTeamId: A, runs: 5 });
  g.add('PENALTY', { toTeamId: B, runs: 5 });
  g.add('END_INNINGS', { reason: 'MANUAL' });
  g.open(B, y, z, a);
  expect(g.i).toMatchObject({ runs: 5, target: 6 });
  g.add('PENALTY', { toTeamId: A, runs: 5 });
  expect(g.i.target).toBe(11);
  expect(scorecard(g.state)[0]).toMatchObject({ runs: 10, extras: { pen: 10 } });
});
it('EC-028 disabled byes and leg byes reject both inputs', () => {
  const g = new Game(config({ byesAllowed: false, legByesAllowed: false }));
  expect(g.invalid({ byes: 1 }).ok).toBe(false);
  expect(g.invalid({ legByes: 1 }).ok).toBe(false);
});
it.each([true, false])('EC-029 caught with crossing, modern rule %s', (modern) => {
  const g = new Game(config({ newBatterOnStrikeAfterCatch: modern }));
  g.ball({ wicket: wicket('CAUGHT', a, { fielderId: y, crossed: true }) });
  expect(g.i.striker).toBe(modern ? null : b);
});
it('EC-030 run out after one completed run', () => {
  const g = new Game();
  g.ball({
    batRuns: 1,
    wicket: wicket('RUN_OUT', a, { end: 'NON_STRIKER', fielderId: y, fielder2Id: z }),
  });
  g.add('BATTER_IN', { batterId: c, end: 'NON_STRIKER' });
  expect(g.i).toMatchObject({
    striker: b,
    nonStriker: c,
    fielding: [{ kind: 'ASSIST' }, { kind: 'ASSIST' }],
  });
});
it('EC-031 non-striker run out on wide', () => {
  const g = new Game();
  g.ball({ delivery: 'WIDE', wicket: wicket('RUN_OUT', b, { end: 'NON_STRIKER', fielderId: y }) });
  expect(g.i).toMatchObject({ runs: 1, balls: 0, striker: a, nonStriker: null });
});
it('EC-032 wicket then end-of-over swap', () => {
  const g = new Game(config({ ballsPerOver: 1 }));
  g.ball({ wicket: wicket('BOWLED') });
  expect(nextPrompts(g.state)).toEqual(['NEED_NEW_BATTER', 'NEED_NEW_BOWLER']);
  g.add('BATTER_IN', { batterId: c, end: 'NON_STRIKER' });
  expect(g.i.striker).toBe(b);
});
it('EC-033 crossing without a completed run', () => {
  const g = new Game();
  g.ball({ wicket: wicket('RUN_OUT', a, { end: 'NON_STRIKER', fielderId: y }) });
  expect(g.i).toMatchObject({ striker: b, nonStriker: null, runs: 0 });
});
it('EC-034 retired hurt returns to original figures', () => {
  const g = new Game();
  g.ball({ batRuns: 2 });
  g.add('RETIRE', { batterId: a, kind: 'HURT' });
  expect(scorecard(g.state)[0]?.batting[0]?.dismissal).toBe('retired hurt');
  g.add('RETURN_BATTER', { batterId: a, end: 'STRIKER' });
  expect(g.i.wickets).toBe(0);
  expect(g.i.batting[0]?.runs).toBe(2);
});
it('EC-035 retired out consumes a wicket without a delivery', () => {
  const g = new Game();
  g.add('RETIRE', { batterId: b, kind: 'OUT' });
  expect(g.i).toMatchObject({ balls: 0, wickets: 1, bowling: [] });
});
it('EC-036 threshold suggests retirement, then the batter can return at the end', () => {
  const g = new Game(config({ retireAtRuns: 25 }));
  g.ball({ batRuns: 25, completedRuns: 0 });
  expect(nextPrompts(g.state)).toEqual(['RETIRE_SUGGESTED']);
  g.ball();
  g.add('RETIRE', { batterId: a, kind: 'NOT_OUT_RULE' });
  g.add('BATTER_IN', { batterId: c, end: 'STRIKER' });
  g.ball({ wicket: wicket('BOWLED', c) });
  g.add('BATTER_IN', { batterId: d, end: 'STRIKER' });
  g.ball({ wicket: wicket('BOWLED', d) });
  expect(nextPrompts(g.state)).toEqual(['RETURN_RETIRED_OR_END']);
  g.add('RETURN_BATTER', { batterId: a, end: 'STRIKER' });
  expect(g.i.batting[0]?.runs).toBe(25);
});
it('EC-037 configured wall catch credits bowler', () => {
  const g = new Game(
    config({
      customDismissals: [
        {
          code: 'WALL',
          label: 'Hit the wall',
          allowedOn: ['LEGAL'],
          creditBowler: true,
          needsFielder: false,
          allowedOnFreeHit: false,
        },
      ],
    }),
  );
  g.ball({ wicket: wicket('WALL') });
  expect(g.i.bowling[0]?.wickets).toBe(1);
  expect(g.i.batting[0]?.dismissal).toBe('Hit the wall');
});
it('EC-038 disabled LBW omitted from choices and rejected', () => {
  const g = new Game(config({ lbwAllowed: false }));
  expect(allowedDismissals(g.state.match, g.i, 'LEGAL')).not.toContain('LBW');
  expect(g.invalid({ wicket: wicket('LBW') }).ok).toBe(false);
});
it('EC-039 hat-trick spans overs and ignores an intervening wide', () => {
  const g = new Game(config({ ballsPerOver: 2, allowConsecutiveOvers: true }));
  g.ball({ wicket: wicket('BOWLED') });
  g.add('BATTER_IN', { batterId: c, end: 'STRIKER' });
  g.ball({ wicket: wicket('BOWLED', c) });
  g.add('BATTER_IN', { batterId: d, end: 'NON_STRIKER' });
  g.add('NEW_OVER', { bowlerId: x });
  g.ball({ delivery: 'WIDE' });
  g.ball({ wicket: wicket('LBW', b) });
  expect(g.i.bowling[0]?.hatTricks).toBe(1);
});
it('EC-040 substitute catch retains fielding credit', () => {
  const g = new Game();
  const sub = uid(300);
  g.add('SUB_FIELDER', { teamId: B, playerId: sub, replacing: z });
  g.ball({ wicket: wicket('CAUGHT', a, { fielderId: sub, isSubFielder: true }) });
  expect(g.i.batting[0]?.dismissal).toContain('sub (' + sub + ')');
  expect(performances(g.state).find((p) => p.playerId === sub)?.fielding[0]?.asSub).toBe(true);
});
