import { result, type MatchResult } from './result';
import { nrrBalls } from './scorecard';
import type { MatchState } from './types';

export const formats = ['LEAGUE', 'KNOCKOUT', 'GROUPS_KO', 'CUSTOM'] as const;
export type TournamentFormat = (typeof formats)[number];
export const tieCriteria = ['Wins', 'NRR', 'Head-to-head', 'Wickets'] as const;
export type Criterion = (typeof tieCriteria)[number];
export const defaultPoints = { win: 2, loss: 0, tie: 1, nr: 1 };
export type Entry = { id: string; group: string; withdrawn: boolean };
export type Pair = { a: string | null; b: string | null; round: string; group: string };
export interface TournamentScore {
  winner: string | null;
  kind: MatchResult['kind'];
  innings: { team: string; runs: number; overs: number; wickets: number }[];
}
export function tournamentScore(state: MatchState): TournamentScore | null {
  const r = result(state);
  if (!r) return null;
  return {
    winner: r.winnerTeamId,
    kind: r.kind,
    innings: state.match.innings
      .filter((i) => !i.superOver)
      .map((i) => ({
        team: i.teamId,
        runs: i.runs,
        overs: nrrBalls(i) / i.bpo,
        wickets: i.wickets,
      })),
  };
}
export interface Game extends Pair {
  score: TournamentScore | null;
  status: string;
}
export function roundRobin(ids: readonly string[], group: string, double: boolean) {
  const wheel: (string | null)[] = [...ids],
    games: Pair[] = [];
  if (ids.length < 2) return games;
  if (wheel.length % 2) wheel.push(null);
  const rounds = wheel.length - 1;
  for (let r = 0; r < rounds; r++) {
    for (let j = 0; j < wheel.length / 2; j++) {
      const a = wheel[j]!,
        b = wheel[wheel.length - 1 - j]!;
      games.push({ a, b, group, round: 'Round ' + (r + 1) });
    }
    wheel.splice(1, 0, wheel.pop()!);
  }
  return double
    ? [
        ...games,
        ...games.map((g) => ({ ...g, a: g.b, b: g.a, round: 'Return ' + g.round.toLowerCase() })),
      ]
    : games;
}
function knockout(seeds: readonly (string | null)[]) {
  let size = 2;
  while (size < seeds.length) size *= 2;
  let order = [0, 1];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((i) => [i, n - 1 - i]);
  }
  const games: Pair[] = [];
  for (let n = size; n >= 2; n /= 2)
    for (let i = 0; i < n / 2; i++)
      games.push({
        round: n === 2 ? 'Final' : n === 4 ? 'Semi-final' : n === 8 ? 'Quarter-final' : 'Last ' + n,
        group: '',
        a: n === size ? (seeds[order[2 * i]!] ?? null) : null,
        b: n === size ? (seeds[order[2 * i + 1]!] ?? null) : null,
      });
  return games;
}
export function generateFixtures(
  format: TournamentFormat,
  entries: Entry[],
  double: boolean,
  advance: number,
) {
  if (format === 'CUSTOM') return [];
  if (format === 'KNOCKOUT') return knockout(entries.map((t) => t.id));
  const groups = [...new Set(entries.map((t) => t.group))];
  const games = groups.flatMap((g) =>
    roundRobin(
      entries.filter((t) => t.group === g).map((t) => t.id),
      g,
      double,
    ),
  );
  if (format === 'GROUPS_KO')
    games.push(...knockout(Array<string | null>(groups.length * advance).fill(null)));
  return games;
}
export const isKnockout = (round: string) =>
  ['Final', 'Semi-final', 'Quarter-final'].includes(round) || round.startsWith('Last ');
export function fixtureStatus(
  p: Pair,
  entries: Entry[],
  policy: 'Walkover' | 'Void',
  pending: boolean,
) {
  if (pending) return 'Pending';
  if (!p.a || !p.b) return 'Bye';
  const out = entries.filter((t) => t.withdrawn && (t.id === p.a || t.id === p.b));
  if (!out.length) return 'Scheduled';
  return out.length === 2 || policy === 'Void'
    ? 'Void'
    : out[0]!.id === p.a
      ? 'Walkover B'
      : 'Walkover A';
}
export function winner(g: Game) {
  if (g.score) return g.score.winner;
  if (g.status === 'Bye') return g.a ?? g.b;
  return g.status === 'Walkover A' ? g.a : g.status === 'Walkover B' ? g.b : null;
}
export function decided(g: Game) {
  return !!g.score || ['Bye', 'Walkover A', 'Walkover B', 'Void'].includes(g.status);
}
export function standings(
  entries: Entry[],
  games: Game[],
  points = defaultPoints,
  order: readonly Criterion[] = tieCriteria,
) {
  const table = entries.map((e) => ({
    ...e,
    played: 0,
    wins: 0,
    losses: 0,
    ties: 0,
    nr: 0,
    points: 0,
    runsFor: 0,
    oversFor: 0,
    runsAgainst: 0,
    oversAgainst: 0,
    wickets: 0,
    nrr: 0,
    form: '',
  }));
  const byId = new Map(table.map((r) => [r.id, r]));
  const groupGames = games.filter(
    (g) => !isKnockout(g.round) && !!g.a && !!g.b && decided(g) && g.status !== 'Void',
  );
  for (const g of groupGames) {
    for (const [id, opponent] of [
      [g.a!, g.b!],
      [g.b!, g.a!],
    ] as const) {
      const t = byId.get(id);
      if (!t) continue;
      const win = winner(g);
      const code = win ? (win === id ? 'W' : 'L') : g.score?.kind === 'TIE' ? 'T' : 'N';
      t.played++;
      t.form = (t.form + code).slice(-5);
      if (code === 'W') {
        t.wins++;
        t.points += points.win;
      } else if (code === 'L') {
        t.losses++;
        t.points += points.loss;
      } else if (code === 'T') {
        t.ties++;
        t.points += points.tie;
      } else {
        t.nr++;
        t.points += points.nr;
      }
      if (!g.score || code === 'N') continue;
      for (const i of g.score.innings) {
        if (i.team === id) {
          t.runsFor += i.runs;
          t.oversFor += i.overs;
        } else if (i.team === opponent) {
          t.runsAgainst += i.runs;
          t.oversAgainst += i.overs;
          t.wickets += i.wickets;
        }
      }
    }
  }
  for (const t of table)
    t.nrr =
      (t.oversFor ? t.runsFor / t.oversFor : 0) -
      (t.oversAgainst ? t.runsAgainst / t.oversAgainst : 0);
  type Row = (typeof table)[number];
  function rank(rows: Row[], keys: readonly ('Points' | Criterion)[]): Row[] {
    const [key, ...rest] = keys;
    if (!key || rows.length <= 1) return rows;
    const ids = new Set(rows.map((r) => r.id));
    const mini = new Map<string, number>();
    if (key === 'Head-to-head')
      for (const g of groupGames.filter((g) => ids.has(g.a!) && ids.has(g.b!))) {
        const win = winner(g);
        for (const id of [g.a!, g.b!])
          mini.set(
            id,
            (mini.get(id) ?? 0) +
              (win
                ? win === id
                  ? points.win
                  : points.loss
                : g.score?.kind === 'TIE'
                  ? points.tie
                  : points.nr),
          );
      }
    const buckets = new Map<number, Row[]>();
    for (const r of rows) {
      const v =
        key === 'Points'
          ? r.points
          : key === 'Wins'
            ? r.wins
            : key === 'NRR'
              ? Number(r.nrr.toFixed(12))
              : key === 'Wickets'
                ? r.wickets
                : (mini.get(r.id) ?? 0);
      const bucket = buckets.get(v) ?? [];
      bucket.push(r);
      buckets.set(v, bucket);
    }
    return [...buckets].sort(([a], [b]) => b - a).flatMap(([, bucket]) => rank(bucket, rest));
  }
  return [...new Set(entries.map((e) => e.group))].flatMap((group) =>
    rank(
      table.filter((r) => r.group === group),
      ['Points', ...order],
    ),
  );
}
export function resolveBracket(
  games: Game[],
  entries: Entry[],
  format: TournamentFormat,
  advance: number,
  table: ReturnType<typeof standings>,
  policy: 'Walkover' | 'Void',
) {
  const pool = games.filter((g) => !isKnockout(g.round)),
    bracket = games.filter((g) => isKnockout(g.round));
  if (!bracket.length) return pool;
  const groups = [...new Set(entries.map((e) => e.group))];
  let seeds: (string | null)[] = entries.map((e) => e.id);
  if (format === 'GROUPS_KO') {
    seeds = [];
    for (let i = 0; i < advance; i++)
      for (const g of groups)
        seeds.push(table.filter((t) => t.group === g && !t.withdrawn)[i]?.id ?? null);
  }
  const template = knockout(seeds),
    resolved: Game[] = [];
  let offset = 0,
    previous: Game[] = [];
  while (offset < bracket.length) {
    const round = bracket[offset]!.round,
      level: Game[] = [];
    for (let i = 0; offset + i < bracket.length && bracket[offset + i]!.round === round; i++) {
      const original = bracket[offset + i]!,
        left = previous[i * 2],
        right = previous[i * 2 + 1];
      const pending = previous.length
        ? !left ||
          !right ||
          !decided(left) ||
          !decided(right) ||
          (!!left.score && !winner(left)) ||
          (!!right.score && !winner(right))
        : format === 'GROUPS_KO' && pool.some((g) => !decided(g));
      const a = pending ? null : left ? winner(left) : template[offset + i]!.a,
        b = pending ? null : right ? winner(right) : template[offset + i]!.b;
      const pair = { ...original, a, b };
      level.push(
        original.score ||
          (['Live', 'Walkover A', 'Walkover B', 'Void'].includes(original.status) &&
            !!original.a &&
            !!original.b)
          ? original
          : { ...pair, status: fixtureStatus(pair, entries, policy, pending) },
      );
    }
    resolved.push(...level);
    offset += level.length;
    previous = level;
  }
  return [...pool, ...resolved];
}
