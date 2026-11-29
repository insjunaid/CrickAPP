import { readFileSync, readdirSync } from 'node:fs';
import { it, expect } from 'vitest';
import {
  replay,
  career,
  matchCareer,
  teamCareer,
  qualifies,
  tenMatchStreak,
  leaderboard,
  boards,
} from '../src';

const folder = new URL('./fixtures/', import.meta.url);
function project(file: string) {
  const f = JSON.parse(readFileSync(new URL(file, folder), 'utf8'));
  const r = replay(f.config, f.events);
  if (!r.ok) throw Error(r.reason);
  return matchCareer(r.state, Date.UTC(2022, 10, 13));
}
it('EC-042 common batter has two innings and one appearance in each of 50 matches', () => {
  const ledger = project('gully-six-overs.json'),
    rows: typeof ledger.players = [],
    teams: typeof ledger.teams = [];
  for (let i = 0; i < 50; i++) {
    const matchId = String(i),
      date = i * 86400000;
    rows.push(...ledger.players.map((r) => ({ ...r, matchId, date })));
    teams.push(...ledger.teams.map((t) => ({ ...t, matchId, date })));
  }
  const common = rows.filter((p) => p.playerId.endsWith('00c')),
    c = career(common);
  expect(c).toMatchObject({
    matches: 50,
    innings: 100,
    runs: 900,
    balls: 1800,
    notOuts: 100,
    fours: 150,
    high: 12,
    highNotOut: true,
    average: null,
    sr: 50,
  });
  expect(c.form.map((r) => r.runs)).toEqual([6, 12, 6, 12, 6]);
  expect(c.duels.map((d) => [d.runs, d.balls])).toEqual([
    [600, 900],
    [300, 900],
  ]);
  expect(teamCareer(teams.filter((t) => t.teamId === teams[0]!.teamId))).toMatchObject({
    matches: 50,
    wins: 50,
    highest: 24,
    lowest: 24,
    biggestRuns: 12,
  });
  expect(tenMatchStreak(common, teams)).toBe(true);
  expect(
    tenMatchStreak(
      common.filter((p) => Number(p.matchId) % 4 === 0),
      teams,
    ),
  ).toBe(false);
  expect(leaderboard(rows, 'Runs')[0]).toMatchObject({ id: common[0]!.playerId, value: 900 });
});
it('EC-070 boards enforce configurable career qualification and aggregate across innings', () => {
  const all = readdirSync(folder).flatMap((file) => project(file).players);
  for (const board of boards)
    expect(
      leaderboard(all, board, { innings: 1, balls: 1, bowlingBalls: 1 }).length,
    ).toBeGreaterThan(0);
  expect(leaderboard(all, 'Economy', { innings: 0, balls: 0, bowlingBalls: 100000 })).toEqual([]);
  const c = career([]);
  expect(c.average).toBeNull();
  expect(c.economy).toBeNull();
  expect(c.badges).toEqual([]);
});
it('career filters combine match conditions and default to regulation innings', () => {
  const { players } = project('super-over.json'),
    row = players.find((p) => p.superOver)!;
  expect(qualifies(row, {})).toBeFalsy();
  expect(
    qualifies(row, {
      includeSuperOvers: true,
      year: '2022',
      oversBucket: row.oversBucket,
      venueType: row.venueType,
      teamId: row.teamId,
      ballType: row.ballType,
    }),
  ).toBe(true);
  expect(qualifies(row, { includeSuperOvers: true, year: '2023' })).toBeFalsy();
  expect(qualifies({ ...row, abandoned: true }, { includeSuperOvers: true })).toBeFalsy();
  expect(
    qualifies(
      { ...row, abandoned: true },
      { includeAbandoned: true, includeSuperOvers: true, teamId: 'other' },
    ),
  ).toBeFalsy();
});
