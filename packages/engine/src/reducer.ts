import type { MatchEvent, EventOf } from 'shared';
import {
  available,
  bowlers,
  canReturn,
  chooseBatter,
  current,
  dismiss,
  inningsPlan,
  nextTeam,
  opponent,
  refresh,
  required,
  roster,
  startPartnership,
  team,
} from './innings';
import { recordBall } from './delivery';
import { prompts } from './prompts';
import { deriveResult } from './result';
import { failure, type Match, type Innings } from './types';
function start(m: Match, p: EventOf<'INNINGS_START'>['payload']) {
  const prev = current(m);
  if (!m.toss || (prev && !prev.end) || p.battingTeamId !== nextTeam(m))
    return failure('INNINGS_ORDER', 'Check toss and batting order');
  const { superOver, quota, target } = inningsPlan(m);
  if (
    Boolean(p.isSuperOver) !== superOver ||
    (prev && m.innings.length % 2 === 0 && m.config.rules.tieBreaker === 'BOWL_OUT')
  )
    return failure('TIE_BREAK', 'Check the tie-break format');
  const rules = m.config.rules,
    fieldingTeamId = opponent(m, p.battingTeamId);
  const squad = roster(m, p.battingTeamId, 'batsForBoth');
  if (
    !squad.includes(p.strikerId) ||
    p.nonStrikerId === p.strikerId ||
    (p.nonStrikerId !== null && !squad.includes(p.nonStrikerId)) ||
    rules.singleBatting !== (p.nonStrikerId === null)
  )
    return failure('OPENERS', 'Choose eligible openers');
  const pen = m.penalties[p.battingTeamId] ?? 0;
  const i: Innings = {
    battingSquad: squad,
    teamId: p.battingTeamId,
    fieldingTeamId,
    superOver,
    bpo: rules.ballsPerOver,
    quota,
    maxWickets: 0,
    runs: pen,
    wickets: 0,
    balls: 0,
    extras: { w: 0, nb: 0, b: 0, lb: 0, pen },
    striker: p.strikerId,
    nonStriker: p.nonStrikerId,
    bowler: p.bowlerId,
    freeHit: false,
    needsBowler: false,
    overBowlers: [p.bowlerId],
    previousBowlers: [],
    overCharged: 0,
    batting: [],
    bowling: [],
    deliveries: [],
    fow: [],
    partnerships: [],
    fielding: [],
    newPartnership: true,
    target,
    revised: false,
    end: null,
  };
  if (!bowlers(m, i).some((p) => p.playerId === i.bowler && p.eligible))
    return failure('BOWLER', 'Choose an eligible opening bowler');
  chooseBatter(i, p.strikerId, 'STRIKER');
  if (p.nonStrikerId) chooseBatter(i, p.nonStrikerId, 'NON_STRIKER');
  m.penalties[i.teamId] = 0;
  m.innings.push(i);
  refresh(m, i);
}
type Ordinary = Exclude<MatchEvent, EventOf<'UNDO' | 'REDO' | 'EDIT_EVENT' | 'REOPEN_MATCH'>>;
export function reduce(m: Match, e: Ordinary) {
  const i = current(m);
  if (e.type === 'AWARD_OVERRIDE') {
    if (
      !deriveResult(m) ||
      (!m.config.teams.some((t) => t.squad.some((p) => p.playerId === e.payload.playerId)) &&
        !m.subs.some((p) => p.playerId === e.payload.playerId))
    )
      return failure('AWARD', 'Select a match participant after completion');
    const stand = e.payload.partnership;
    if (stand) {
      if (
        e.payload.award !== 'BEST_PARTNERSHIP' ||
        !m.innings[stand.innings]?.partnerships[stand.stand]?.batters.includes(e.payload.playerId)
      )
        return failure('AWARD', 'Select a recorded partnership');
      m.partnershipAward = stand;
    } else if (e.payload.award === 'BEST_PARTNERSHIP') delete m.partnershipAward;
    m.awards[e.payload.award] = e.payload.playerId;
    return;
  }
  if (deriveResult(m)) return failure('MATCH_COMPLETE', 'Match is complete');
  switch (e.type) {
    case 'MATCH_END':
      if (
        (e.payload.kind === 'CONCEDED' && !team(m, e.payload.winnerTeamId ?? '')) ||
        (e.payload.kind !== 'CONCEDED' && e.payload.winnerTeamId)
      )
        return failure('WINNER', 'Check the winner');
      m.override = e.payload;
      return;
    case 'TOSS':
      if (m.toss || !team(m, e.payload.winnerTeamId))
        return failure('TOSS', 'Choose a match team at the toss');
      m.toss = e.payload;
      return;
    case 'INNINGS_START':
      return start(m, e.payload);
    case 'ADD_PLAYER': {
      const t = team(m, e.payload.teamId);
      if (
        !t ||
        m.config.teams.some((t) => t.squad.some((p) => p.playerId === e.payload.playerId)) ||
        m.subs.some((p) => p.playerId === e.payload.playerId)
      )
        return failure('SQUAD', 'Choose a new player and a match team');
      t.squad.push({ playerId: e.payload.playerId });
      if (i && !i.end && i.teamId === t.teamId) {
        i.battingSquad.push(e.payload.playerId);
        refresh(m, i);
      }
      return;
    }
    case 'RULES_CHANGED': {
      const p = e.payload.patch;
      if (
        i &&
        (!i.end || m.innings.length % 2 === 1) &&
        p.ballsPerOver !== undefined &&
        p.ballsPerOver !== i.bpo
      )
        return failure('OVER_LENGTH', 'Keep over length fixed for this innings pair');
      if (
        i &&
        ((p.singleBatting !== undefined && p.singleBatting !== m.config.rules.singleBatting) ||
          (p.lastManStanding !== undefined && p.lastManStanding !== m.config.rules.lastManStanding))
      )
        return failure('BATTING_MODE', 'Set batting mode before play');
      if (m.config.format === 'SINGLE_BATTING' && p.singleBatting === false)
        return failure('BATTING_MODE', 'Single batting is required');
      Object.assign(m.config.rules, p);
      if (i && !i.end) refresh(m, i);
      return;
    }
    case 'BOWL_OUT_ATTEMPT': {
      if (
        !prompts(m).includes('BOWL_OUT_ATTEMPT') ||
        e.payload.teamId !== (m.attempts.length % 2 === 0 ? i!.teamId : i!.fieldingTeamId) ||
        !roster(m, e.payload.teamId, 'bowlsForBoth').includes(e.payload.bowlerId)
      )
        return failure('BOWL_OUT', 'Check team order and bowler');
      m.attempts.push(e.payload);
      return;
    }
  }
  if (!i || i.end) return failure('NO_ACTIVE_INNINGS', 'Start the next innings');
  switch (e.type) {
    case 'BALL': {
      const blocking = prompts(m).find((p) => p !== 'RETIRE_SUGGESTED');
      if (blocking) return failure(blocking, 'Resolve ' + blocking + ' before the next ball');
      const r = m.config.rules;
      if (
        !r.allowQuotaFallback &&
        r.maxOversPerBowler !== null &&
        (i.bowling.find((b) => b.id === i.bowler)?.balls ?? 0) >= r.maxOversPerBowler * i.bpo
      )
        return failure('BOWLER_QUOTA', 'Choose a replacement bowler');
      return recordBall(m, i, e);
    }
    case 'NEW_OVER':
    case 'CHANGE_BOWLER': {
      const mid = e.type === 'CHANGE_BOWLER';
      if (mid === i.needsBowler) return failure('OVER_BOUNDARY', 'Check whether a new over is due');
      const option = bowlers(m, i, mid).find((p) => p.playerId === e.payload.bowlerId);
      if (!option?.eligible)
        return failure(option?.reason ?? 'BOWLER', 'Choose an eligible bowler');
      i.bowler = e.payload.bowlerId;
      i.needsBowler = false;
      if (mid) i.overBowlers.push(i.bowler);
      else {
        i.overCharged = 0;
        i.overBowlers = [i.bowler];
      }
      return;
    }
    case 'SET_STRIKER':
      if (![i.striker, i.nonStriker].includes(e.payload.strikerId))
        return failure('STRIKER', 'Choose a batter at the crease');
      if (i.striker !== e.payload.strikerId) [i.striker, i.nonStriker] = [i.nonStriker, i.striker];
      return;
    case 'BATTER_IN':
    case 'RETURN_BATTER':
    case 'DISMISS_WITHOUT_DELIVERY': {
      const p = e.payload,
        spot = p.end === 'STRIKER' ? i.striker : i.nonStriker;
      if (
        spot ||
        (p.end === 'NON_STRIKER' && m.config.rules.singleBatting) ||
        (e.type === 'RETURN_BATTER'
          ? !canReturn(m, i, p.batterId)
          : !available(m, i).includes(p.batterId)) ||
        (p.batterId === i.bowler && !i.needsBowler)
      )
        return failure('BATTER', 'Choose an eligible batter for the vacant end');
      chooseBatter(i, p.batterId, p.end);
      if (e.type === 'DISMISS_WITHOUT_DELIVERY') {
        dismiss(
          i,
          i.batting.find((b) => b.id === p.batterId)!,
          'timed out',
        );
        if (p.end === 'STRIKER') i.striker = null;
        else i.nonStriker = null;
      }
      refresh(m, i);
      return;
    }
    case 'RETIRE': {
      const p = e.payload,
        b = i.batting.find((b) => b.id === p.batterId && b.status === 'ACTIVE');
      if (!b) return failure('RETIRE', 'Choose a batter at the crease');
      if (p.kind === 'OUT') dismiss(i, b, 'retired out');
      else {
        b.status = p.kind;
        b.dismissal = null;
      }
      if (i.striker === b.id) i.striker = null;
      else i.nonStriker = null;
      i.newPartnership = true;
      refresh(m, i);
      return;
    }
    case 'SUB_FIELDER': {
      const p = e.payload;
      if (
        p.teamId !== i.fieldingTeamId ||
        m.config.teams.some((t) => t.squad.some((q) => q.playerId === p.playerId)) ||
        m.subs.some(
          (s) => s.playerId === p.playerId || (p.replacing && s.replacing === p.replacing),
        ) ||
        (p.replacing &&
          (!team(m, p.teamId)!.squad.some((q) => q.playerId === p.replacing) ||
            p.replacing === i.bowler))
      )
        return failure('SUB_FIELDER', 'Check substitute and replaced fielder');
      m.subs.push(p);
      return;
    }
    case 'PENALTY': {
      const { toTeamId, runs } = e.payload;
      if (!team(m, toTeamId)) return failure('PENALTY', 'Choose a match team');
      const other = m.innings.at(-2);
      if (toTeamId === i.teamId) {
        i.runs += runs;
        i.extras.pen += runs;
        if (i.striker && (i.nonStriker || required(m, i) === 1)) startPartnership(i).runs += runs;
      } else if (i.target !== null && other) {
        other.runs += runs;
        other.extras.pen += runs;
        i.target += runs;
      } else m.penalties[toTeamId] = (m.penalties[toTeamId] ?? 0) + runs;
      refresh(m, i);
      return;
    }
    case 'CHANGE_OVERS': {
      const { oversPerInnings, revisedTarget } = e.payload,
        quota = oversPerInnings * i.bpo;
      if (
        i.superOver ||
        quota < i.balls ||
        quota > i.quota ||
        (revisedTarget !== undefined && i.target === null)
      )
        return failure('QUOTA', 'Check overs bowled and chase target');
      i.quota = quota;
      m.config.oversPerInnings = oversPerInnings;
      if (revisedTarget !== undefined) {
        i.target = revisedTarget;
        i.revised = true;
      }
      refresh(m, i);
      return;
    }
    case 'END_INNINGS':
      i.end = e.payload.reason;
      return;
  }
}
