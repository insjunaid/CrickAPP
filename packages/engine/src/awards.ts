import type { AwardCode } from 'shared';
import { deriveResult } from './result';
import { performances, rate } from './scorecard';
import type { MatchState } from './types';

export function awards(
  s: MatchState,
  overrides: Partial<Record<AwardCode, string>> = s.match.awards,
) {
  const winner = deriveResult(s.match)?.winnerTeamId,
    short = s.match.config.oversPerInnings <= 10;
  const players = new Map<string, ReturnType<typeof newPlayer>>();
  function newPlayer(id: string) {
    return {
      id,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      wickets: 0,
      conceded: 0,
      legal: 0,
      dots: 0,
      fielding: 0,
      battingPoints: 0,
      bowlingPoints: 0,
      points: 0,
      won: false,
      srEligible: false,
      econEligible: false,
    };
  }
  for (const p of performances(s)) {
    const row = players.get(p.playerId) ?? newPlayer(p.playerId);
    players.set(row.id, row);
    const i = s.match.innings[p.innings]!,
      b = p.bat,
      w = p.bowl;
    row.won ||= p.teamId === winner;
    let batting = 0,
      bowling = 0;
    if (b) {
      row.runs += b.runs;
      row.balls += b.balls;
      row.fours += b.fours;
      row.sixes += b.sixes;
      const [low, mid, high] = short ? ([15, 25, 50] as const) : ([25, 50, 100] as const);
      const sr = rate(b.runs, b.balls, 100) ?? 0,
        eligible = b.balls >= (short ? 6 : Math.min(10, Math.ceil(i.balls * 0.2))) && b.balls > 0;
      row.srEligible ||= eligible;
      batting =
        b.runs +
        b.fours +
        2 * b.sixes +
        (b.runs >= high ? 16 : b.runs >= mid ? 8 : b.runs >= low ? 4 : 0) +
        (eligible ? (sr >= 200 ? 6 : sr >= 150 ? 4 : sr >= 130 ? 2 : sr < 70 ? -2 : 0) : 0) -
        (b.status === 'OUT' && !b.runs ? 2 : 0);
    }
    if (w) {
      row.wickets += w.wickets;
      row.legal += w.balls;
      row.conceded += w.conceded;
      row.dots += w.dots;
      const econ = rate(w.conceded, w.balls, 6) ?? 0;
      const bonus = i.deliveries.filter(
        (d) =>
          d.bowler === w.id &&
          ['BOWLED', 'LBW', 'HIT_WICKET'].includes(d.payload.wicket?.kind ?? ''),
      ).length;
      bowling =
        w.wickets * 25 +
        bonus * 8 +
        (w.wickets >= 5 ? 16 : w.wickets === 4 ? 8 : w.wickets === 3 ? 4 : 0) +
        12 * w.maidens +
        w.dots +
        (w.balls >= i.bpo
          ? econ <= 5
            ? 6
            : econ <= 6
              ? 4
              : econ <= 7
                ? 2
                : econ >= 12
                  ? -4
                  : 0
          : 0);
      row.econEligible ||=
        w.balls >=
        Math.max(
          i.bpo,
          Math.ceil((s.match.config.rules.maxOversPerBowler ?? i.quota / i.bpo) * i.bpo * 0.2),
        );
    }
    const field = p.fielding.reduce(
      (v, f) => v + (f.kind === 'CATCH' ? 8 : f.kind === 'ASSIST' ? 6 : 12),
      0,
    );
    row.fielding += field;
    row.battingPoints += batting;
    row.bowlingPoints += bowling;
    row.points += (batting + bowling + field) * (p.teamId === winner ? 1.1 : 1);
  }
  const all = [...players.values()];
  type Row = (typeof all)[number];
  const sr = (p: Row) => rate(p.runs, p.balls, 100) ?? 0;
  const econ = (p: Row) => rate(p.conceded, p.legal, 6) ?? Infinity;
  function best(rows: Row[], compare: (a: Row, b: Row) => number) {
    return [...rows].sort((a, b) => compare(a, b) || a.id.localeCompare(b.id))[0]?.id ?? null;
  }
  const batting = all.filter((p) => p.balls || p.runs),
    bowling = all.filter((p) => p.legal || p.wickets || p.conceded);
  const bestPart = s.match.innings
    .filter((i) => !i.superOver || s.match.config.rules.countSuperOverInCareerStats)
    .flatMap((i) => i.partnerships)
    .sort((a, b) => b.runs - a.runs)[0];
  return {
    winners: {
      POTM: best(
        all,
        (a, b) =>
          b.points - a.points ||
          Number(b.won) - Number(a.won) ||
          b.wickets - a.wickets ||
          b.runs - a.runs ||
          sr(b) - sr(a),
      ),
      BEST_BATTER: best(batting, (a, b) => b.runs - a.runs || sr(b) - sr(a) || a.balls - b.balls),
      BEST_BOWLER: best(
        bowling,
        (a, b) => b.wickets - a.wickets || a.conceded - b.conceded || econ(a) - econ(b),
      ),
      MOST_SIXES: best(
        batting.filter((p) => p.sixes),
        (a, b) => b.sixes - a.sixes || a.balls - b.balls,
      ),
      MOST_FOURS: best(
        batting.filter((p) => p.fours),
        (a, b) => b.fours - a.fours || a.balls - b.balls,
      ),
      BEST_ECONOMY: best(
        all.filter((p) => p.econEligible),
        (a, b) => econ(a) - econ(b),
      ),
      HIGHEST_SR: best(
        all.filter((p) => p.srEligible),
        (a, b) => sr(b) - sr(a),
      ),
      BEST_FIELDER: best(
        all.filter((p) => p.fielding),
        (a, b) => b.fielding - a.fielding,
      ),
      MOST_DOTS: best(bowling, (a, b) => b.dots - a.dots),
      BEST_PARTNERSHIP: bestPart?.batters ?? [],
      ...overrides,
      ...(s.match.partnershipAward
        ? {
            BEST_PARTNERSHIP:
              s.match.innings[s.match.partnershipAward.innings]!.partnerships[
                s.match.partnershipAward.stand
              ]!.batters,
          }
        : {}),
    },
    breakdown: all,
  };
}
