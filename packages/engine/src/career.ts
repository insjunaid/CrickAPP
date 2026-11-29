import { performances, rate } from './scorecard';
import { awards } from './awards';
import { result, type MatchResult } from './result';
import type { MatchState } from './types';
import { creditsBowler } from './delivery';

export interface CareerContext {
  date: number;
  teamId: string;
  matchId: string;
  venueType: string;
  ballType: string;
  tournamentId: string;
  oversBucket: string;
  abandoned: boolean;
}
export type CareerFilters = Partial<
  Pick<CareerContext, 'teamId' | 'venueType' | 'ballType' | 'tournamentId' | 'oversBucket'>
> & { year?: string; includeSuperOvers?: boolean; includeAbandoned?: boolean };
export function qualifies(row: CareerContext & { superOver?: boolean }, f: CareerFilters) {
  return (
    (!row.superOver || f.includeSuperOvers) &&
    (!row.abandoned || f.includeAbandoned) &&
    (!f.year || String(new Date(row.date).getUTCFullYear()) === f.year) &&
    (['teamId', 'venueType', 'ballType', 'tournamentId', 'oversBucket'] as const).every(
      (k) => !f[k] || f[k] === row[k],
    )
  );
}
type Performance = ReturnType<typeof performances>[number];
export interface Duel {
  bowler: string;
  runs: number;
  balls: number;
  dismissals: number;
}
export type CareerRow = Performance &
  CareerContext & {
    potm: boolean;
    sixInOver: boolean;
    duels: Duel[];
    dismissalKind: string | null;
  };
export type TeamRow = MatchResult &
  CareerContext & { tossWon: boolean; first: boolean; totals: number[] };
export function matchCareer(s: MatchState, date: number, aliases = new Map<string, string>()) {
  const outcome = result(s),
    players: CareerRow[] = [],
    teams: TeamRow[] = [];
  if (!outcome) return { players, teams };
  const cfg = s.match.config,
    overs = cfg.oversPerInnings;
  const context = {
    date,
    matchId: cfg.matchId,
    venueType: cfg.venueType,
    ballType: cfg.ballType,
    tournamentId: cfg.tournamentId ?? '',
    oversBucket: overs <= 5 ? '≤5' : overs <= 10 ? '6–10' : overs <= 20 ? '11–20' : '21+',
    abandoned: outcome.kind === 'ABANDONED',
  };
  const rows = performances(s, true);
  const potm = awards(s).winners.POTM;
  for (const t of cfg.teams) {
    teams.push({
      ...context,
      ...outcome,
      teamId: t.teamId,
      tossWon: s.match.toss?.winnerTeamId === t.teamId,
      first: s.match.innings[0]?.teamId === t.teamId,
      totals: s.match.innings
        .filter((i) => i.teamId === t.teamId && !i.superOver)
        .map((i) => i.runs),
    });
    for (const { playerId } of t.squad)
      if (!rows.some((p) => p.teamId === t.teamId && p.playerId === playerId && !p.superOver))
        rows.push({
          matchId: cfg.matchId,
          teamId: t.teamId,
          playerId,
          innings: -1,
          superOver: false,
          bat: null,
          bowl: null,
          careerEconomy: null,
          fielding: [],
        });
  }
  for (const p of rows) {
    const innings = s.match.innings[p.innings],
      duels = new Map<string, Duel>(),
      sixes = new Map<number, number>();
    let dismissalKind: string | null = null;
    if (p.bat && innings)
      for (const d of innings.deliveries) {
        const w = d.payload.wicket;
        if (w?.outBatterId === p.playerId) dismissalKind = w.kind;
        if (d.striker !== p.playerId) continue;
        const bowler = aliases.get(d.bowler) ?? d.bowler;
        const duel = duels.get(bowler) ?? { bowler, runs: 0, balls: 0, dismissals: 0 };
        duel.runs += d.payload.batRuns;
        duel.balls += Number(d.payload.delivery !== 'WIDE');
        duel.dismissals += Number(!!w && creditsBowler(cfg.rules, w.kind));
        duels.set(bowler, duel);
        if (d.payload.isBoundary && d.payload.batRuns === 6)
          sixes.set(d.over, (sixes.get(d.over) ?? 0) + 1);
      }
    players.push({
      ...p,
      ...context,
      playerId: aliases.get(p.playerId) ?? p.playerId,
      potm: potm === p.playerId,
      sixInOver: [...sixes.values()].some((n) => n >= 6),
      duels: [...duels.values()],
      dismissalKind: dismissalKind ?? p.bat?.dismissal ?? null,
    });
  }
  return { players, teams };
}
export function career(rows: readonly CareerRow[]) {
  const matches = new Set<string>(),
    awardsWon = new Set<string>(),
    dismissals: Record<string, number> = {},
    duels = new Map<string, Duel>();
  let runs = 0,
    balls = 0,
    fours = 0,
    sixes = 0,
    dots = 0,
    outs = 0,
    innings = 0,
    high = 0,
    highNotOut = false,
    thirties = 0,
    fifties = 0,
    hundreds = 0,
    ducks = 0,
    golden = 0;
  let legal = 0,
    conceded = 0,
    wickets = 0,
    maidens = 0,
    bowlDots = 0,
    wides = 0,
    noBalls = 0,
    three = 0,
    five = 0,
    hatTricks = 0,
    best: { w: number; r: number } | null = null;
  let catches = 0,
    keeper = 0,
    stumpings = 0,
    direct = 0,
    assisted = 0;
  const form: { date: number; matchId: string; innings: number; runs: number; out: boolean }[] = [];
  for (const p of rows) {
    matches.add(p.matchId);
    if (p.potm) awardsWon.add(p.matchId);
    const b = p.bat,
      w = p.bowl;
    if (b && (b.balls || b.status === 'OUT')) {
      const out = b.status === 'OUT';
      innings++;
      outs += Number(out);
      runs += b.runs;
      balls += b.balls;
      fours += b.fours;
      sixes += b.sixes;
      dots += b.dots;
      if (b.runs > high || (b.runs === high && !out)) {
        high = b.runs;
        highNotOut = !out;
      }
      thirties += Number(b.runs >= 30 && b.runs < 50);
      fifties += Number(b.runs >= 50 && b.runs < 100);
      hundreds += Number(b.runs >= 100);
      ducks += Number(out && !b.runs);
      golden += Number(out && !b.runs && b.balls === 1);
      if (out && p.dismissalKind)
        dismissals[p.dismissalKind] = (dismissals[p.dismissalKind] ?? 0) + 1;
      form.push({ date: p.date, matchId: p.matchId, innings: p.innings, runs: b.runs, out });
    }
    if (w) {
      legal += w.balls;
      conceded += w.conceded;
      wickets += w.wickets;
      maidens += w.maidens;
      bowlDots += w.dots;
      wides += w.wides;
      noBalls += w.noBalls;
      three += Number(w.wickets >= 3);
      five += Number(w.wickets >= 5);
      hatTricks += w.hatTricks;
      if (
        (w.balls || w.noBalls || w.wides || w.wickets) &&
        (!best || w.wickets > best.w || (w.wickets === best.w && w.conceded < best.r))
      )
        best = { w: w.wickets, r: w.conceded };
    }
    for (const f of p.fielding) {
      catches += Number(f.kind === 'CATCH');
      keeper += Number(f.kind === 'CATCH' && f.keeper);
      stumpings += Number(f.kind === 'STUMPING');
      direct += Number(f.kind === 'DIRECT');
      assisted += Number(f.kind === 'ASSIST');
    }
    for (const d of p.duels) {
      const v = duels.get(d.bowler) ?? { bowler: d.bowler, runs: 0, balls: 0, dismissals: 0 };
      v.runs += d.runs;
      v.balls += d.balls;
      v.dismissals += d.dismissals;
      duels.set(v.bowler, v);
    }
  }
  const badges = [
    ['First 25', high >= 25],
    ['First 50', high >= 50],
    ['First 100', high >= 100],
    ['Three-wicket haul', three > 0],
    ['Five-wicket haul', five > 0],
    ['Hat-trick', hatTricks > 0],
    ['Six sixes in an over', rows.some((p) => p.sixInOver)],
    ['Maiden over', maidens > 0],
    ['Five POTMs', awardsWon.size >= 5],
    ['Ten POTMs', awardsWon.size >= 10],
  ] as const;
  return {
    matches: matches.size,
    innings,
    notOuts: innings - outs,
    runs,
    balls,
    fours,
    sixes,
    high,
    highNotOut,
    average: rate(runs, outs, 1),
    sr: rate(runs, balls, 100),
    boundaryPct: rate(4 * fours + 6 * sixes, runs, 100),
    dotPct: rate(dots, balls, 100),
    thirties,
    fifties,
    hundreds,
    ducks,
    golden,
    dismissals,
    legal,
    conceded,
    wickets,
    maidens,
    bowlDots,
    wides,
    noBalls,
    three,
    five,
    hatTricks,
    best,
    bowlAverage: rate(conceded, wickets, 1),
    bowlSr: rate(legal, wickets, 1),
    economy: rate(conceded, legal, 6),
    economyTrend: rows
      .filter((p) => p.careerEconomy !== null)
      .sort(
        (a, b) => a.date - b.date || a.matchId.localeCompare(b.matchId) || a.innings - b.innings,
      )
      .slice(-10)
      .map((p) => p.careerEconomy!),
    catches,
    keeper,
    stumpings,
    direct,
    assisted,
    keeperDismissals: keeper + stumpings,
    potms: awardsWon.size,
    duels: [...duels.values()],
    badges: badges.filter(([, earned]) => earned).map(([name]) => name),
    form: form
      .sort(
        (a, b) => b.date - a.date || b.matchId.localeCompare(a.matchId) || b.innings - a.innings,
      )
      .slice(0, 5),
  };
}
export function teamCareer(rows: readonly TeamRow[]) {
  const wins = rows.filter((r) => r.teamId === r.winnerTeamId);
  const pct = (matches: readonly TeamRow[]) =>
    rate(matches.filter((r) => r.teamId === r.winnerTeamId).length, matches.length, 100);
  const totals = rows.flatMap((r) => r.totals);
  return {
    matches: rows.length,
    wins: wins.length,
    losses: rows.filter((r) => r.winnerTeamId && r.winnerTeamId !== r.teamId).length,
    ties: rows.filter((r) => r.kind === 'TIE').length,
    noResults: rows.filter((r) => r.kind === 'NO_RESULT').length,
    abandoned: rows.filter((r) => r.abandoned).length,
    winPct: pct(rows),
    tossWinPct: pct(rows.filter((r) => r.tossWon)),
    batFirstPct: pct(rows.filter((r) => r.first)),
    chasingPct: pct(rows.filter((r) => !r.first)),
    highest: totals.length ? Math.max(...totals) : null,
    lowest: totals.length ? Math.min(...totals) : null,
    biggestRuns: Math.max(0, ...wins.filter((r) => r.kind === 'RUNS').map((r) => r.margin ?? 0)),
    biggestWickets: Math.max(
      0,
      ...wins.filter((r) => r.kind === 'WICKETS').map((r) => r.margin ?? 0),
    ),
  };
}
