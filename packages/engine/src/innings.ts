import type { Match, Innings, Batter, Bowler, MatchState } from './types';
export const current = (m: Match) => m.innings.at(-1);
export const team = (m: Match, id: string) => m.config.teams.find((t) => t.teamId === id);
export const opponent = (m: Match, id: string) =>
  m.config.teams.find((t) => t.teamId !== id)!.teamId;
export function roster(m: Match, id: string, role: 'batsForBoth' | 'bowlsForBoth') {
  return team(m, id)!
    .squad.map((p) => p.playerId)
    .filter((idInSquad) => {
      const common = m.config.commonPlayers.find((p) => p.playerId === idInSquad);
      return !common || common.homeTeamId === id || common[role];
    });
}
export function available(m: Match, i: Innings) {
  return i.battingSquad.filter((id) => !i.batting.some((p) => p.id === id));
}
export function canReturn(m: Match, i: Innings, id: string) {
  const p = i.batting.find((p) => p.id === id);
  return (
    p?.status === 'HURT' ||
    (p?.status === 'NOT_OUT_RULE' &&
      available(m, i).length === 0 &&
      !i.batting.some((q) => q.status === 'HURT'))
  );
}
export function required(m: Match, i: Innings) {
  if (m.config.rules.singleBatting) return 1;
  const remaining =
    i.battingSquad.length -
    i.wickets -
    i.batting.filter((p) => p.status === 'HURT' || p.status === 'NOT_OUT_RULE').length;
  return m.config.rules.lastManStanding && remaining <= 1 ? 1 : 2;
}
export function refresh(m: Match, i: Innings) {
  const rules = m.config.rules;
  i.maxWickets = i.battingSquad.length - (rules.singleBatting || rules.lastManStanding ? 0 : 1);
  if (i.superOver) i.maxWickets = Math.min(i.maxWickets, rules.superOverWickets);
  if (i.target !== null && i.runs >= i.target) i.end = 'TARGET';
  else if (i.balls >= i.quota) i.end = 'OVERS';
  else if (i.wickets >= i.maxWickets) i.end = 'ALL_OUT';
  if (required(m, i) === 1 && !i.striker && i.nonStriker) {
    i.striker = i.nonStriker;
    i.nonStriker = null;
  }
}
export function chooseBatter(i: Innings, id: string, end: 'STRIKER' | 'NON_STRIKER') {
  if (end === 'STRIKER') i.striker = id;
  else i.nonStriker = id;
  const old = i.batting.find((p) => p.id === id);
  if (old) old.status = 'ACTIVE';
  else
    i.batting.push({
      id,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      dots: 0,
      status: 'ACTIVE',
      dismissal: null,
    });
  i.newPartnership = true;
}
export function bowlingRow(i: Innings): Bowler {
  const row = i.bowling.find((p) => p.id === i.bowler);
  if (row) return row;
  const created = {
    id: i.bowler,
    balls: 0,
    conceded: 0,
    wickets: 0,
    maidens: 0,
    dots: 0,
    wides: 0,
    noBalls: 0,
    streak: 0,
    hatTricks: 0,
  };
  i.bowling.push(created);
  return created;
}
export function dismiss(i: Innings, p: Batter, text: string) {
  p.status = 'OUT';
  p.dismissal = text;
  i.wickets++;
  i.fow.push({ id: p.id, runs: i.runs, wickets: i.wickets, balls: i.balls });
}
export function startPartnership(i: Innings) {
  if (i.newPartnership) {
    i.partnerships.push({
      batters: [i.striker, i.nonStriker].filter((id): id is string => id !== null),
      runs: 0,
      balls: 0,
      contributions: {},
    });
    i.newPartnership = false;
  }
  return i.partnerships.at(-1)!;
}
export function bowlers(m: Match, i: Innings, mid = false) {
  const rules = m.config.rules;
  const out = roster(m, i.fieldingTeamId, 'bowlsForBoth').map((playerId) => {
    const balls = i.bowling.find((p) => p.id === playerId)?.balls ?? 0;
    let reason: string | null = null;
    if (playerId === i.striker || playerId === i.nonStriker) reason = 'AT_CREASE';
    else if (m.subs.some((s) => s.teamId === i.fieldingTeamId && s.replacing === playerId))
      reason = 'REPLACED';
    else if (mid && playerId === i.bowler) reason = 'CURRENT_BOWLER';
    else if (rules.maxOversPerBowler !== null && balls >= rules.maxOversPerBowler * i.bpo)
      reason = 'BOWLER_QUOTA';
    else if (!rules.allowConsecutiveOvers && i.previousBowlers.includes(playerId))
      reason = 'BOWLER_CONSECUTIVE_OVER';
    return { playerId, reason, eligible: reason === null, warning: null as string | null };
  });
  if (!out.some((p) => p.eligible)) {
    const relax = out.some((p) => p.reason === 'BOWLER_CONSECUTIVE_OVER')
      ? 'BOWLER_CONSECUTIVE_OVER'
      : rules.allowQuotaFallback
        ? 'BOWLER_QUOTA'
        : null;
    for (const p of out)
      if (relax && p.reason === relax) {
        p.eligible = true;
        p.warning = relax;
        p.reason = null;
      }
  }
  return out;
}
export function eligibleBowlers(s: MatchState) {
  const i = current(s.match);
  return i ? bowlers(s.match, i) : [];
}
export function eligibleFielders(m: Match, i: Innings) {
  return [
    ...new Set([
      ...team(m, i.fieldingTeamId)!.squad.map((p) => p.playerId),
      ...m.subs.filter((s) => s.teamId === i.fieldingTeamId).map((s) => s.playerId),
    ]),
  ].filter(
    (id) =>
      id !== i.striker &&
      id !== i.nonStriker &&
      !m.subs.some((s) => s.teamId === i.fieldingTeamId && s.replacing === id),
  );
}
export function nextTeam(m: Match) {
  const i = current(m);
  if (i) return m.innings.length % 2 === 0 ? i.teamId : i.fieldingTeamId;
  return m.toss!.decision === 'BAT' ? m.toss!.winnerTeamId : opponent(m, m.toss!.winnerTeamId);
}

export function inningsPlan(m: Match) {
  const previous = current(m);
  const superOver = m.innings.length >= 2 || m.config.format === 'SUPER_OVER_ONLY';
  const quota = (superOver ? 1 : m.config.oversPerInnings) * m.config.rules.ballsPerOver;
  const target = previous && m.innings.length % 2 === 1 ? previous.runs + 1 : null;
  return { superOver, quota, target };
}
