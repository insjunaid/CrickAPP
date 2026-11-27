import type { BallPayload } from 'shared';
export const formatOvers = (balls: number, bpo: number) =>
  Math.floor(balls / bpo) + '.' + (balls % bpo);
export function dismissalText(kind: string, bowler: string, fielder?: string, assist?: string) {
  switch (kind) {
    case 'BOWLED':
      return 'b ' + bowler;
    case 'CAUGHT':
      return 'c ' + fielder + ' b ' + bowler;
    case 'LBW':
      return 'lbw b ' + bowler;
    case 'STUMPED':
      return 'st ' + fielder + ' b ' + bowler;
    case 'RUN_OUT':
      return 'run out (' + fielder + (assist ? ' / ' + assist : '') + ')';
    case 'HIT_WICKET':
      return 'hit wicket b ' + bowler;
    default:
      return kind.toLowerCase().replaceAll('_', ' ');
  }
}
export function ballLabel(p: BallPayload, runs: number) {
  const extra =
    p.delivery === 'WIDE'
      ? 'wd'
      : p.delivery === 'NO_BALL'
        ? 'nb'
        : p.byes
          ? 'b'
          : p.legByes
            ? 'lb'
            : '';
  const summary = extra ? String(runs) + extra : String(runs);
  return p.wicket ? (runs ? summary + ' + W' : 'W') : summary;
}
