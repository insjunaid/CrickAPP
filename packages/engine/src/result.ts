import type { Match, MatchState } from './types';
import { current } from './innings';
export type MatchResult = {
  kind: 'RUNS' | 'WICKETS' | 'TIE' | 'ABANDONED' | 'NO_RESULT' | 'CONCEDED' | 'BOWL_OUT';
  winnerTeamId: string | null;
  margin: number | null;
  ballsLeft: number | null;
  revised: boolean;
  superOver: boolean;
};
export function deriveResult(m: Match): MatchResult | null {
  const i = current(m);
  const base = {
    winnerTeamId: null,
    margin: null,
    ballsLeft: null,
    revised: i?.revised ?? false,
    superOver: i?.superOver ?? false,
  };
  if (m.override)
    return { ...base, kind: m.override.kind, winnerTeamId: m.override.winnerTeamId ?? null };
  if (!i?.end || i.target === null) return null;
  if (i.runs >= i.target)
    return {
      ...base,
      kind: 'WICKETS',
      winnerTeamId: i.teamId,
      margin: i.maxWickets - i.wickets,
      ballsLeft: i.quota - i.balls,
    };
  if (i.runs < i.target - 1)
    return { ...base, kind: 'RUNS', winnerTeamId: i.fieldingTeamId, margin: i.target - 1 - i.runs };
  const rules = m.config.rules;
  if (rules.tieBreaker === 'TIE' || (rules.tieBreaker === 'SUPER_OVER' && i.superOver))
    return { ...base, kind: 'TIE' };
  if (rules.tieBreaker === 'BOWL_OUT') {
    const [a, b] = m.config.teams.map((t) => m.attempts.filter((x) => x.teamId === t.teamId)) as [
      typeof m.attempts,
      typeof m.attempts,
    ];
    const lead = a.filter((x) => x.hit).length - b.filter((x) => x.hit).length;
    const n = rules.bowlOutAttempts;
    const decided = lead > Math.max(0, n - b.length) || -lead > Math.max(0, n - a.length);
    if (decided && (Math.max(a.length, b.length) <= n || a.length === b.length))
      return {
        ...base,
        kind: 'BOWL_OUT',
        winnerTeamId: m.config.teams[lead > 0 ? 0 : 1].teamId,
        margin: Math.abs(lead),
      };
  }
  return null;
}
export const result = (s: MatchState) => deriveResult(s.match);

export function resultText(
  s: MatchState,
  names: Readonly<Record<string, string>> = {},
): string | null {
  const r = result(s);
  if (!r) return null;
  const winner = r.winnerTeamId && (names[r.winnerTeamId] ?? r.winnerTeamId);
  const suffix = r.revised ? ' (revised target)' : r.superOver ? ' (super over)' : '';
  switch (r.kind) {
    case 'RUNS':
    case 'WICKETS': {
      const unit = r.kind === 'RUNS' ? 'run' : 'wicket';
      return winner + ' won by ' + r.margin + ' ' + unit + (r.margin === 1 ? '' : 's') + suffix;
    }
    case 'CONCEDED':
      return winner + ' won by concession';
    case 'BOWL_OUT':
      return winner + ' won the bowl-out';
    case 'ABANDONED':
      return 'Abandoned';
    case 'NO_RESULT':
      return 'No result';
    case 'TIE':
      return 'Tie' + suffix;
  }
}
