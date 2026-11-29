import { ordinaryDismissals, type BallPayload, type EventOf } from 'shared';
import { bowlingRow, dismiss, eligibleFielders, refresh, startPartnership, team } from './innings';
import { ballLabel, dismissalText } from './format';
import { failure, type Match, type Innings } from './types';
const onNoBall = ['RUN_OUT', 'OBSTRUCTING', 'HIT_TWICE'];
const onWide = ['RUN_OUT', 'OBSTRUCTING', 'STUMPED', 'HIT_WICKET'];
const bowlerCredit = ['BOWLED', 'CAUGHT', 'LBW', 'STUMPED', 'HIT_WICKET'];
export function creditsBowler(rules: Match['config']['rules'], kind: string) {
  return (
    rules.customDismissals.find((d) => d.code === kind)?.creditBowler ?? bowlerCredit.includes(kind)
  );
}
export function allowedDismissals(m: Match, i: Innings, delivery: BallPayload['delivery']) {
  const r = m.config.rules;
  return [
    ...ordinaryDismissals.filter(
      (k) =>
        k !== 'TIMED_OUT' &&
        k !== 'RETIRED_OUT' &&
        (k !== 'LBW' || r.lbwAllowed) &&
        (!i.freeHit || onNoBall.includes(k)) &&
        (delivery !== 'WIDE' || onWide.includes(k)) &&
        (delivery !== 'NO_BALL' || onNoBall.includes(k)),
    ),
    ...r.customDismissals
      .filter((k) => k.allowedOn.includes(delivery) && (!i.freeHit || k.allowedOnFreeHit))
      .map((k) => k.code),
  ];
}
function checkBall(m: Match, i: Innings, p: BallPayload) {
  const r = m.config.rules;
  if ((p.byes && !r.byesAllowed) || (p.legByes && !r.legByesAllowed))
    return 'These extras are disabled';
  if (
    (p.byes && p.legByes) ||
    (p.batRuns && (p.byes || p.legByes)) ||
    (p.delivery === 'WIDE' && (p.batRuns || p.byes || p.legByes)) ||
    (p.delivery !== 'WIDE' && p.wideRunsRan)
  )
    return 'Choose one compatible source of runs';
  const w = p.wicket;
  if (!w) return;
  if (!allowedDismissals(m, i, p.delivery).includes(w.kind))
    return 'Cannot be ' + w.kind.toLowerCase() + ' on this delivery';
  if (
    w.outBatterId !== i.striker &&
    (w.outBatterId !== i.nonStriker || !['RUN_OUT', 'OBSTRUCTING'].includes(w.kind))
  )
    return 'Dismissed batter is not eligible at this end';
  if (w.kind === 'RUN_OUT' && !w.end) return 'Choose the broken end';
  const custom = r.customDismissals.find((k) => k.code === w.kind);
  const needs = custom?.needsFielder ?? ['CAUGHT', 'RUN_OUT', 'STUMPED'].includes(w.kind);
  if (
    needs !== Boolean(w.fielderId) ||
    (w.fielder2Id && (w.kind !== 'RUN_OUT' || w.fielderId === w.fielder2Id))
  )
    return 'Choose the required fielders';
  if ([w.fielderId, w.fielder2Id].some((id) => id && !eligibleFielders(m, i).includes(id)))
    return 'Fielder is not eligible';
  if (
    w.isSubFielder &&
    !m.subs.some((s) => s.teamId === i.fieldingTeamId && s.playerId === w.fielderId)
  )
    return 'Register the substitute first';
  if (
    ['CAUGHT', 'BOWLED', 'LBW', 'STUMPED', 'HIT_WICKET'].includes(w.kind) &&
    p.batRuns + p.byes + p.legByes + p.wideRunsRan > 0
  )
    return 'Runs cannot be completed with this dismissal';
}
export function recordBall(m: Match, i: Innings, e: EventOf<'BALL'>) {
  const p = e.payload,
    r = m.config.rules;
  const why = checkBall(m, i, p);
  if (why) return failure('INVALID_DELIVERY', why);
  const striker = i.striker!,
    partner = i.nonStriker;
  const batter = i.batting.find((b) => b.id === striker)!;
  const bowler = bowlingRow(i);
  const wide = p.delivery === 'WIDE',
    nb = p.delivery === 'NO_BALL';
  const legal = wide ? !r.wideRebowl : nb ? !r.noBallRebowl : true;
  const wides = wide ? r.wideRuns + p.wideRunsRan : 0,
    noBalls = nb ? r.noBallRuns : 0;
  const charged = p.batRuns + wides + noBalls,
    runs = charged + p.byes + p.legByes;
  const over = Math.floor(i.balls / i.bpo),
    ball = (i.balls % i.bpo) + 1;
  i.runs += runs;
  i.balls += Number(legal);
  i.extras.w += wides;
  i.extras.nb += noBalls;
  i.extras.b += p.byes;
  i.extras.lb += p.legByes;
  batter.runs += p.batRuns;
  batter.balls += Number(!wide);
  batter.dots += Number(!wide && p.batRuns === 0);
  batter.fours += Number(p.isBoundary && p.batRuns === 4);
  batter.sixes += Number(p.isBoundary && p.batRuns === 6);
  bowler.balls += Number(legal);
  bowler.conceded += charged;
  bowler.dots += Number(legal && runs === 0);
  bowler.wides += Number(wide);
  bowler.noBalls += Number(nb);
  i.overCharged += charged;
  const partnership = startPartnership(i);
  partnership.runs += runs;
  partnership.balls += Number(legal);
  partnership.contributions[striker] = (partnership.contributions[striker] ?? 0) + p.batRuns;
  const completed =
    p.completedRuns ?? (p.isBoundary ? 0 : p.batRuns + p.byes + p.legByes + p.wideRunsRan);
  if (partner && completed % 2) [i.striker, i.nonStriker] = [partner, striker];
  const w = p.wicket;
  let credited = false;
  if (w) {
    const custom = r.customDismissals.find((d) => d.code === w.kind);
    credited = creditsBowler(r, w.kind);
    bowler.wickets += Number(credited);
    const isSub = (id: string) =>
      m.subs.some((s) => s.teamId === i.fieldingTeamId && s.playerId === id);
    const fieldText = (id: string | undefined) => id && (isSub(id) ? 'sub (' + id + ')' : id);
    dismiss(
      i,
      i.batting.find((b) => b.id === w.outBatterId)!,
      custom?.label ??
        dismissalText(w.kind, i.bowler, fieldText(w.fielderId), fieldText(w.fielder2Id)),
    );
    for (const id of [w.fielderId, w.fielder2Id]) {
      if (!id || !['CAUGHT', 'STUMPED', 'RUN_OUT'].includes(w.kind)) continue;
      const kind =
        w.kind === 'RUN_OUT'
          ? w.fielder2Id
            ? 'ASSIST'
            : 'DIRECT'
          : w.kind === 'CAUGHT'
            ? 'CATCH'
            : 'STUMPING';
      i.fielding.push({
        id,
        kind,
        asSub: isSub(id),
        keeper: team(m, i.fieldingTeamId)!.squad.some((p) => p.playerId === id && p.isKeeper),
      });
    }
    if (w.kind === 'RUN_OUT' && partner) {
      const survivor = w.outBatterId === striker ? partner : striker;
      i.striker = w.end === 'STRIKER' ? null : survivor;
      i.nonStriker = w.end === 'STRIKER' ? survivor : null;
    } else if (w.kind === 'CAUGHT' && partner) {
      const crossed = !r.newBatterOnStrikeAfterCatch && w.crossed;
      i.striker = crossed ? partner : null;
      i.nonStriker = crossed ? null : partner;
    } else if (i.striker === w.outBatterId) i.striker = null;
    else i.nonStriker = null;
    i.newPartnership = true;
  }
  if (credited) {
    bowler.streak++;
    if (bowler.streak % 3 === 0) bowler.hatTricks++;
  } else if (!wide && !nb) bowler.streak = 0;
  i.freeHit = (nb && r.freeHitOnNoBall) || (i.freeHit && (wide || nb));
  i.deliveries.push({
    id: e.id,
    over,
    ball,
    striker,
    bowler: i.bowler,
    payload: p,
    runs,
    charged,
    legal,
    score: i.runs,
    wickets: i.wickets,
    label: ballLabel(p, runs),
  });
  if (legal && i.balls % i.bpo === 0) {
    if (i.overBowlers.length === 1 && i.overCharged === 0) bowler.maidens++;
    i.previousBowlers = [...i.overBowlers];
    i.needsBowler = true;
    if (partner) [i.striker, i.nonStriker] = [i.nonStriker, i.striker];
  }
  refresh(m, i);
}
