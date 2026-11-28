import { expect, it } from 'vitest';
import {
  contextBeforeBall,
  laterUndoTargets,
  historyTargets,
  applyEvent,
  awards,
  commentary,
  liveSummary,
  nextPrompts,
  replay,
  result,
  scorecard,
  validate,
} from '../src';
import { A, B, a, b, c, x, y, z, config, dot, Game, uid, wicket } from './helpers';
it('EC-001 correct a four to a six by undo or edit', () => {
  for (const edit of [true, false]) {
    const g = new Game();
    const old = g.ball({ batRuns: 4, isBoundary: true });
    if (edit) g.edit(old, { batRuns: 6, isBoundary: true });
    else {
      g.undo(old);
      g.ball({ batRuns: 6, isBoundary: true });
    }
    expect(scorecard(g.state)[0]).toMatchObject({
      runs: 6,
      batting: [{ runs: 6, fours: 0, sixes: 1, strikeRate: 600 }, {}],
      bowling: [{ runs: 6 }],
    });
  }
});
it('EC-002 editing parity reassigns later batting figures', () => {
  const g = new Game();
  const id = g.ball();
  g.ball({ batRuns: 4, isBoundary: true });
  g.ball();
  g.ball();
  g.edit(id, { batRuns: 1 });
  expect(g.i.batting.map((p) => p.runs)).toEqual([1, 4]);
  expect(g.log).toHaveLength(7);
  expect(g.log[2]?.payload).toEqual(dot);
});
it('EC-003 a failed edit identifies the first conflicting delivery', () => {
  const g = new Game();
  const id = g.ball();
  const later = g.ball();
  const res = applyEvent(
    g.state,
    g.event('EDIT_EVENT', { targetEventId: id, newPayload: { ...dot, wicket: wicket('BOWLED') } }),
  );
  expect(res).toMatchObject({ ok: false, failedEventId: later, code: 'NEED_NEW_BATTER' });
  expect(g.i.wickets).toBe(0);
});
it('EC-004 undo over selection then the closing ball', () => {
  const g = new Game(config({ ballsPerOver: 1 }));
  const ball = g.ball();
  const over = g.add('NEW_OVER', { bowlerId: y });
  g.undo(over);
  expect(nextPrompts(g.state)).toEqual(['NEED_NEW_BOWLER']);
  g.undo(ball);
  expect(nextPrompts(g.state)).toEqual([]);
  expect(g.i.bowler).toBe(x);
});
it('EC-005 undo across innings break clears the target', () => {
  const g = new Game(config({ ballsPerOver: 1 }, 1));
  const ball = g.ball({ batRuns: 2 });
  const start = g.open(B, y, z, a);
  g.undo(start);
  g.undo(ball);
  expect(g.i).toMatchObject({ end: null, target: null, balls: 0 });
  expect(nextPrompts(g.state)).toEqual([]);
});
it('EC-006 ten undos and redos restore the entire scoring state', () => {
  const g = new Game(config({ ballsPerOver: 12 }));
  const ids = Array.from({ length: 10 }, () => g.ball({ batRuns: 1 }));
  const before = g.state;
  for (const id of [...ids].reverse()) g.undo(id);
  for (const id of ids) g.redo(id);
  expect(g.state.match).toEqual(before.match);
  expect(g.log.length).toBe(before.events.length + 20);
});
it('EC-007 new scoring clears redo', () => {
  const g = new Game();
  const id = g.ball();
  g.undo(id);
  g.ball();
  expect(validate(g.state, g.event('REDO', { targetEventId: id }))).toMatchObject({
    code: 'REDO_ORDER',
  });
});
it('EC-008 manual strike swap and undo', () => {
  const g = new Game();
  const id = g.add('SET_STRIKER', { strikerId: b });
  expect(g.i.striker).toBe(b);
  g.undo(id);
  expect(g.i.striker).toBe(a);
});
it('EC-009 correct an earlier over allocation or change bowler going forward', () => {
  const g = new Game(config({ ballsPerOver: 2 }));
  g.ball();
  g.ball();
  const over = g.add('NEW_OVER', { bowlerId: y });
  g.ball({ batRuns: 4 });
  g.add('EDIT_EVENT', { targetEventId: over, newPayload: { bowlerId: z } });
  g.add('CHANGE_BOWLER', { bowlerId: y });
  g.ball({ batRuns: 2 });
  expect(g.i.bowling.map((p) => [p.id, p.conceded])).toEqual([
    [x, 0],
    [z, 4],
    [y, 2],
  ]);
});
it('EC-010 reopen to correct result and recompute award inputs', () => {
  const g = new Game(config({ ballsPerOver: 1 }, 1));
  const id = g.ball({ batRuns: 4, isBoundary: true });
  g.open(B, y, z, a);
  g.ball({ batRuns: 2 });
  expect(result(g.state)?.winnerTeamId).toBe(A);
  expect(
    validate(g.state, g.event('EDIT_EVENT', { targetEventId: id, newPayload: dot })),
  ).toMatchObject({ code: 'REOPEN_REQUIRED' });
  g.add('REOPEN_MATCH', {});
  g.edit(id, {});
  expect(result(g.state)?.winnerTeamId).toBe(B);
  expect(awards(g.state).winners.BEST_BATTER).toBe(y);
});
it('EC-011 restore state and blocking prompts from stored JSON', () => {
  const g = new Game();
  g.ball({ wicket: wicket('BOWLED') });
  const restored = replay(g.config, JSON.parse(JSON.stringify(g.log)));
  expect(restored.ok && restored.state.match).toEqual(g.state.match);
  expect(restored.ok && nextPrompts(restored.state)).toEqual(['NEED_NEW_BATTER']);
});
it('EC-075 ordering follows seq with skewed clocks, duplicates are idempotent', () => {
  const g = new Game();
  g.ball();
  const entries = g.log.map((e) => ({ ...e, createdAt: 100 - e.seq })).reverse();
  const r = replay(g.config, [...entries, entries[0]]);
  expect(r.ok && r.state.match).toEqual(g.state.match);
  expect(applyEvent(g.state, g.log.at(-1))).toEqual({ ok: true, state: g.state });
});
it('invalid envelopes, foreign events, sequence collisions and stale corrections return typed failures', () => {
  const g = new Game();
  const first = g.ball(),
    last = g.ball();
  const e = g.event('BALL', dot);
  for (const bad of [
    { ...e, id: 'bad' },
    { ...e, matchId: uid(999) },
    { ...e, seq: 1 },
    { ...e, id: first },
    null,
    { ...e, payload: { ...dot, batRuns: -1 } },
  ])
    expect(applyEvent(g.state, bad).ok).toBe(false);
  for (const bad of [
    { ...e, id: 'bad' },
    { ...e, matchId: uid(999) },
    { ...e, seq: 1 },
    { ...e, id: first },
    null,
  ])
    expect(replay(g.config, [...g.log, bad]).ok).toBe(false);
  expect(validate(g.state, g.event('UNDO', { targetEventId: first }))).toMatchObject({
    code: 'UNDO_ORDER',
  });
  expect(validate(g.state, g.event('REOPEN_MATCH', {}))).toMatchObject({ code: 'REOPEN' });
  expect(
    validate(g.state, g.event('EDIT_EVENT', { targetEventId: e.id, newPayload: dot })),
  ).toMatchObject({ code: 'EDIT_TARGET' });
  expect(
    validate(g.state, g.event('EDIT_EVENT', { targetEventId: last, newPayload: { invalid: 123 } })),
  ).toMatchObject({ code: 'INVALID_EDIT' });
  g.undo(last);
  expect(
    validate(g.state, g.event('EDIT_EVENT', { targetEventId: last, newPayload: dot })).ok,
  ).toBe(false);
  expect(g.log.at(-1)?.type).toBe('UNDO');
});
it('empty state exposes setup prompts and no scorecard', () => {
  const g = new Game(config(), false);
  expect(nextPrompts(g.state)).toEqual(['NEED_TOSS']);
  expect(liveSummary(g.state)).toBeNull();
  expect(commentary(g.state)).toEqual([]);
  g.add('TOSS', { winnerTeamId: B, decision: 'BOWL' });
  expect(nextPrompts(g.state)).toEqual(['NEED_OPENERS']);
  expect(
    validate(
      g.state,
      g.event('INNINGS_START', { strikerId: c, nonStrikerId: b, battingTeamId: B, bowlerId: x }),
    ).ok,
  ).toBe(false);
});

it('offers the latest active action and clears redo when scoring branches', () => {
  const g = new Game(),
    first = g.ball(),
    second = g.ball();
  expect(historyTargets(g.state)).toEqual({ undo: second, redo: undefined });
  g.undo(second);
  expect(historyTargets(g.state)).toEqual({ undo: first, redo: second });
  g.add('REDO', { targetEventId: second });
  expect(historyTargets(g.state)).toEqual({ undo: second, redo: undefined });
  g.undo(second);
  const third = g.ball({ batRuns: 2 });
  expect(historyTargets(g.state)).toEqual({ undo: third, redo: undefined });
});

it('uses corrected strike and free-hit rules when editing an earlier delivery', () => {
  const g = new Game();
  const first = g.ball();
  const undone = g.ball();
  g.undo(undone);
  const delivery = g.ball(),
    later = g.ball();
  g.edit(first, { delivery: 'NO_BALL', batRuns: 1 });
  const before = contextBeforeBall(g.state, delivery)?.innings.at(-1);
  expect(before).toMatchObject({ striker: b, freeHit: true, balls: 0 });
  expect(contextBeforeBall(g.state, undone)).toBeUndefined();
  expect(contextBeforeBall(g.state, uid(999))).toBeUndefined();
  expect(contextBeforeBall(g.state, g.log[0]!.id)).toBeUndefined();
  expect(laterUndoTargets(g.state, delivery)).toEqual([later]);
  expect(laterUndoTargets(g.state, undone)).toEqual([]);
  expect(laterUndoTargets(g.state, uid(999))).toEqual([]);
});
