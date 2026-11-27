import type { Innings, MatchState } from './types';
import { current } from './innings';
import { formatOvers } from './format';
export const rate = (runs: number, balls: number, factor: number) =>
  balls ? (runs * factor) / balls : null;
export function scorecard(s: MatchState) {
  return s.match.innings.map((i) => ({
    teamId: i.teamId,
    superOver: i.superOver,
    runs: i.runs,
    wickets: i.wickets,
    overs: formatOvers(i.balls, i.bpo),
    extras: { ...i.extras },
    batting: i.batting.map((b) => ({
      id: b.id,
      runs: b.runs,
      balls: b.balls,
      fours: b.fours,
      sixes: b.sixes,
      strikeRate: rate(b.runs, b.balls, 100),
      dismissal:
        b.dismissal ??
        (b.status === 'HURT'
          ? 'retired hurt'
          : b.status === 'NOT_OUT_RULE'
            ? 'retired not out'
            : 'not out'),
    })),
    bowling: i.bowling.map((b) => ({
      id: b.id,
      overs: formatOvers(b.balls, i.bpo),
      maidens: b.maidens,
      runs: b.conceded,
      wickets: b.wickets,
      economy: rate(b.conceded, b.balls, i.bpo),
      dots: b.dots,
      wides: b.wides,
      noBalls: b.noBalls,
    })),
    fielding: i.fielding,
    fow: i.fow,
    partnerships: i.partnerships,
    didNotBat: i.battingSquad.filter((id) => !i.batting.some((b) => b.id === id)),
  }));
}
export function commentary(s: MatchState, names: Readonly<Record<string, string>> = {}) {
  return s.match.innings.flatMap((i, innings) =>
    i.deliveries.map((d) => {
      const what = d.payload.wicket
        ? 'OUT, ' + d.payload.wicket.kind.toLowerCase().replaceAll('_', ' ')
        : d.payload.isBoundary && d.payload.batRuns === 6
          ? 'SIX!'
          : d.payload.isBoundary && d.payload.batRuns === 4
            ? 'FOUR!'
            : d.label;
      return {
        eventId: d.id,
        innings,
        over: d.over,
        ball: d.ball,
        text:
          d.over +
          '.' +
          d.ball +
          ' ' +
          (names[d.bowler] ?? d.bowler) +
          ' to ' +
          (names[d.striker] ?? d.striker) +
          ', ' +
          what,
      };
    }),
  );
}
export function liveSummary(s: MatchState) {
  const i = current(s.match);
  if (!i) return null;
  const ballsLeft = Math.max(0, i.quota - i.balls),
    crr = rate(i.runs, i.balls, i.bpo);
  const need = i.target === null ? null : Math.max(0, i.target - i.runs);
  return {
    score: i.runs,
    wickets: i.wickets,
    overs: formatOvers(i.balls, i.bpo),
    crr,
    rrr: need === null ? null : rate(need, ballsLeft, i.bpo),
    target: i.target,
    need,
    ballsLeft,
    projected:
      i.target === null && crr !== null
        ? [0, 1, 2].map((extra) => Math.round(i.runs + ((crr + extra) * ballsLeft) / i.bpo))
        : [],
    partnership: i.newPartnership ? null : (i.partnerships.at(-1) ?? null),
    lastWicket: i.fow.at(-1) ?? null,
    freeHit: i.freeHit,
    thisOver: i.deliveries
      .filter(
        (d) =>
          d.over ===
          (i.needsBowler ? Math.floor(i.balls / i.bpo) - 1 : Math.floor(i.balls / i.bpo)),
      )
      .map((d) => d.label),
  };
}
export const nrrBalls = (i: Innings) => (i.end === 'ALL_OUT' ? i.quota : i.balls);
export function performances(
  s: MatchState,
  includeSuper = s.match.config.rules.countSuperOverInCareerStats,
) {
  if (s.match.override?.kind === 'ABANDONED' && !s.match.innings.some((i) => i.deliveries.length))
    return [];
  return s.match.innings.flatMap((i, index) =>
    !includeSuper && i.superOver
      ? []
      : [i.teamId, i.fieldingTeamId].flatMap((teamId) => {
          const batting = teamId === i.teamId;
          const ids = batting
            ? i.batting.map((b) => b.id)
            : [...new Set([...i.bowling.map((b) => b.id), ...i.fielding.map((f) => f.id)])];
          return ids.map((id) => {
            const bat = batting ? i.batting.find((b) => b.id === id) : undefined,
              bowl = batting ? undefined : i.bowling.find((b) => b.id === id);
            return {
              matchId: s.match.config.matchId,
              teamId,
              innings: index,
              superOver: i.superOver,
              playerId: id,
              bat: bat ?? null,
              bowl: bowl ?? null,
              careerEconomy: bowl ? rate(bowl.conceded, bowl.balls, 6) : null,
              fielding: batting ? [] : i.fielding.filter((f) => f.id === id),
            };
          });
        }),
  );
}
