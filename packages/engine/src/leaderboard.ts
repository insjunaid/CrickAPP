import { career, type CareerRow, type TeamRow } from './career';

export const boards = [
  'Runs',
  'Wickets',
  'Sixes',
  'Fours',
  'Highest score',
  'Bowling figures',
  'Batting average',
  'Strike rate',
  'Economy',
  'Catches',
  'Keeper dismissals',
  'POTMs',
  'Fifties',
] as const;
export type Board = (typeof boards)[number];
export const defaultMinimums = { innings: 3, balls: 30, bowlingBalls: 18 };
export function leaderboard(rows: readonly CareerRow[], board: Board, min = defaultMinimums) {
  const groups = new Map<string, CareerRow[]>();
  for (const r of rows) {
    const group = groups.get(r.playerId) ?? [];
    group.push(r);
    groups.set(r.playerId, group);
  }
  const ranked = [];
  for (const [id, group] of groups) {
    const c = career(group);
    const scores: Record<Board, number | null> = {
      Runs: c.runs,
      Wickets: c.wickets,
      Sixes: c.sixes,
      Fours: c.fours,
      'Highest score': c.innings ? c.high : null,
      'Bowling figures': c.best?.w ?? null,
      'Batting average': c.innings >= min.innings ? c.average : null,
      'Strike rate': c.balls >= min.balls ? c.sr : null,
      Economy: c.legal >= min.bowlingBalls ? c.economy : null,
      Catches: c.catches,
      'Keeper dismissals': c.keeperDismissals,
      POTMs: c.potms,
      Fifties: c.fifties,
    };
    const value = scores[board];
    if (value === null) continue;
    const tie =
      board === 'Bowling figures'
        ? c.best!.r
        : board === 'Highest score'
          ? -Number(c.highNotOut)
          : 0;
    const label =
      board === 'Bowling figures'
        ? value + '/' + c.best!.r
        : board === 'Highest score'
          ? value + (c.highNotOut ? '*' : '')
          : ['Batting average', 'Economy', 'Strike rate'].includes(board)
            ? value.toFixed(2)
            : String(value);
    ranked.push({ id, value, label, tie });
  }
  return ranked.sort(
    (a, b) =>
      (board === 'Economy' ? a.value - b.value : b.value - a.value) ||
      a.tie - b.tie ||
      a.id.localeCompare(b.id),
  );
}
// A streak follows one team's completed fixtures, including games the player missed.
export function tenMatchStreak(appearances: readonly CareerRow[], schedule: readonly TeamRow[]) {
  const played = new Set(appearances.map((p) => p.teamId + '/' + p.matchId)),
    lengths = new Map<string, number>();
  for (const t of [...schedule].sort(
    (a, b) => a.date - b.date || a.matchId.localeCompare(b.matchId),
  )) {
    const n = played.has(t.teamId + '/' + t.matchId) ? (lengths.get(t.teamId) ?? 0) + 1 : 0;
    if (n >= 10) return true;
    lengths.set(t.teamId, n);
  }
  return false;
}
