import { available, canReturn, current, required } from './innings';
import { deriveResult } from './result';
import type { Match, MatchState } from './types';
export type Prompt =
  | 'NEED_TOSS'
  | 'NEED_OPENERS'
  | 'NEED_NEW_BATTER'
  | 'NEED_NEW_BOWLER'
  | 'RETIRE_SUGGESTED'
  | 'RETURN_RETIRED_OR_END'
  | 'INNINGS_BREAK'
  | 'SUPER_OVER_START'
  | 'BOWL_OUT_ATTEMPT'
  | 'MATCH_COMPLETE';
export function prompts(m: Match): Prompt[] {
  if (deriveResult(m)) return ['MATCH_COMPLETE'];
  if (!m.toss) return ['NEED_TOSS'];
  const i = current(m);
  if (!i) return ['NEED_OPENERS'];
  if (i.end) {
    if (m.innings.length % 2) return ['INNINGS_BREAK'];
    return [m.config.rules.tieBreaker === 'BOWL_OUT' ? 'BOWL_OUT_ATTEMPT' : 'SUPER_OVER_START'];
  }
  const list: Prompt[] = [];
  if (!i.striker || (!i.nonStriker && required(m, i) === 2)) {
    list.push(
      !available(m, i).length && i.batting.some((p) => canReturn(m, i, p.id))
        ? 'RETURN_RETIRED_OR_END'
        : 'NEED_NEW_BATTER',
    );
  }
  if (i.needsBowler) list.push('NEED_NEW_BOWLER');
  const { retireAtRuns, retireAtBalls } = m.config.rules;
  if (
    i.batting.some(
      (p) =>
        p.status === 'ACTIVE' &&
        ((retireAtRuns !== null && p.runs >= retireAtRuns) ||
          (retireAtBalls !== null && p.balls >= retireAtBalls)),
    )
  )
    list.push('RETIRE_SUGGESTED');
  return list;
}
export const nextPrompts = (s: MatchState) => prompts(s.match);
