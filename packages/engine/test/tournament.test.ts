import { expect, it } from 'vitest';
import {
  defaultPoints,
  fixtureStatus,
  generateFixtures,
  resolveBracket,
  roundRobin,
  standings,
  tournamentScore,
  winner,
  type Entry,
  type Game,
} from '../src';
import { Game as Match } from './helpers';
const entries: Entry[] = ['a', 'b', 'c', 'd'].map((id) => ({ id, group: '', withdrawn: false }));
const game = (a: string, b: string, won: string | null): Game => ({
  a,
  b,
  round: 'Round 1',
  group: '',
  status: 'Complete',
  score: {
    winner: won,
    kind: won ? 'RUNS' : 'TIE',
    innings: [
      { team: a, runs: 12, overs: 2, wickets: 1 },
      { team: b, runs: 8, overs: 2, wickets: 2 },
    ],
  },
});
it('EC-066 odd leagues give every side one bye per leg and reverse the return fixtures', () => {
  const gs = generateFixtures('LEAGUE', entries.slice(0, 3), true, 2);
  expect(gs).toHaveLength(12);
  for (const t of entries.slice(0, 3))
    expect(gs.filter((g) => (!g.a || !g.b) && (g.a === t.id || g.b === t.id))).toHaveLength(2);
  expect(roundRobin(['a'], '', false)).toEqual([]);
  expect(generateFixtures('CUSTOM', entries, false, 2)).toEqual([]);
});
it('EC-067 tied points split on configured wins, net rate, head-to-head mini-table and wickets', () => {
  const gs = [game('a', 'b', 'a'), game('b', 'c', 'b'), game('c', 'a', 'c')];
  expect(
    standings(entries, gs)
      .slice(0, 3)
      .map((t) => t.points),
  ).toEqual([2, 2, 2]);
  expect(
    standings(entries, [game('b', 'a', 'b'), game('a', 'd', 'a')], defaultPoints, [
      'Head-to-head',
    ])[0]!.id,
  ).toBe('b');
  expect(standings(entries, [game('a', 'b', null)], defaultPoints, ['Wickets'])[0]!.id).toBe('a');
  expect(standings(entries, [game('a', 'b', null)])[0]!.nrr).toBe(2);
  expect(
    standings(entries, [
      { ...game('c', 'd', null), score: { winner: null, kind: 'ABANDONED', innings: [] } },
    ])[2]?.played,
  ).toBe(0);
});
it('EC-068 corrected results recompute pending qualification without replacing a played fixture', () => {
  const groups = entries.map((e, i) => ({ ...e, group: i < 2 ? 'A' : 'B' }));
  const gs: Game[] = generateFixtures('GROUPS_KO', groups, false, 1).map((g) => ({
    ...g,
    status: 'Scheduled',
    score: null,
  }));
  const resolve = () =>
    resolveBracket(gs, groups, 'GROUPS_KO', 1, standings(groups, gs), 'Walkover').at(-1)!;
  expect(resolve().status).toBe('Pending');
  gs[0]!.score = game('a', 'b', 'a').score;
  gs[1]!.score = game('c', 'd', 'c').score;
  expect(resolve()).toMatchObject({ a: 'a', b: 'c' });
  gs[0]!.score = game('a', 'b', 'b').score;
  expect(resolve().a).toBe('b');
  Object.assign(gs[2]!, { a: 'a', b: 'c', status: 'Live' });
  expect(resolve().a).toBe('a');
});
it('EC-069 walkovers award points without NRR and void fixtures award neither', () => {
  const sides = entries.map((e) => ({ ...e, withdrawn: e.id === 'a' }));
  const pair = game('a', 'b', 'a');
  const g = { ...pair, score: null, status: fixtureStatus(pair, sides, 'Walkover', false) };
  expect(winner(g)).toBe('b');
  expect(standings(sides, [g])[0]).toMatchObject({ id: 'b', points: 2, nrr: 0 });
  expect(fixtureStatus({ ...g, a: 'b', b: 'a' }, sides, 'Walkover', false)).toBe('Walkover A');
  expect(winner({ ...g, status: 'Walkover A' })).toBe('a');
  expect(
    standings(sides, [{ ...g, status: fixtureStatus(g, sides, 'Void', false) }]).every(
      (t) => t.played === 0,
    ),
  ).toBe(true);
});
it('knockout byes advance once and drawn semifinals leave the final pending', () => {
  const teams = entries.slice(0, 3);
  const gs: Game[] = generateFixtures('KNOCKOUT', teams, false, 1).map((g) => ({
    ...g,
    score: null,
    status: 'Scheduled',
  }));
  const resolve = () => resolveBracket(gs, teams, 'KNOCKOUT', 1, [], 'Walkover');
  expect(winner(resolve()[0]!)).toBe('a');
  gs[1]!.score = game('b', 'c', null).score;
  expect(resolve()[2]!.status).toBe('Pending');
  gs[1]!.score = game('b', 'c', 'c').score;
  expect(resolve()[2]).toMatchObject({ a: 'a', b: 'c', status: 'Scheduled' });
  expect(resolveBracket([], teams, 'CUSTOM', 1, [], 'Void')).toEqual([]);
  expect(
    generateFixtures(
      'KNOCKOUT',
      Array.from({ length: 16 }, (_, i) => ({ ...teams[0]!, id: String(i) })),
      false,
      1,
    ),
  ).toHaveLength(15);
  const m = new Match();
  expect(tournamentScore(m.state)).toBeNull();
  m.add('MATCH_END', { kind: 'NO_RESULT' });
  expect(tournamentScore(m.state)?.kind).toBe('NO_RESULT');
});
