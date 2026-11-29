import type { BallPayload, EventOf, MatchConfig, MatchEvent } from 'shared';
export type { BallPayload, MatchConfig, MatchEvent, MatchRules } from 'shared';
export interface Batter {
  id: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  dots: number;
  status: 'ACTIVE' | 'HURT' | 'NOT_OUT_RULE' | 'OUT';
  dismissal: string | null;
}
export interface Bowler {
  id: string;
  balls: number;
  conceded: number;
  wickets: number;
  maidens: number;
  dots: number;
  wides: number;
  noBalls: number;
  streak: number;
  hatTricks: number;
}
export interface Delivery {
  id: string;
  over: number;
  ball: number;
  striker: string;
  bowler: string;
  payload: BallPayload;
  runs: number;
  charged: number;
  legal: boolean;
  score: number;
  wickets: number;
  label: string;
}
export interface Partnership {
  batters: string[];
  runs: number;
  balls: number;
  contributions: Record<string, number>;
}
export interface Innings {
  battingSquad: string[];
  teamId: string;
  fieldingTeamId: string;
  superOver: boolean;
  bpo: number;
  quota: number;
  maxWickets: number;
  runs: number;
  wickets: number;
  balls: number;
  extras: { w: number; nb: number; b: number; lb: number; pen: number };
  striker: string | null;
  nonStriker: string | null;
  bowler: string;
  freeHit: boolean;
  needsBowler: boolean;
  overBowlers: string[];
  previousBowlers: string[];
  overCharged: number;
  batting: Batter[];
  bowling: Bowler[];
  deliveries: Delivery[];
  fow: { id: string; runs: number; wickets: number; balls: number }[];
  partnerships: Partnership[];
  newPartnership: boolean;
  fielding: {
    id: string;
    kind: 'CATCH' | 'STUMPING' | 'DIRECT' | 'ASSIST';
    asSub: boolean;
    keeper: boolean;
  }[];
  target: number | null;
  revised: boolean;
  end: 'ALL_OUT' | 'OVERS' | 'TARGET' | 'DECLARED' | 'CONCEDED' | 'MANUAL' | null;
}
export interface Match {
  config: MatchConfig;
  toss: EventOf<'TOSS'>['payload'] | null;
  innings: Innings[];
  penalties: Record<string, number>;
  subs: EventOf<'SUB_FIELDER'>['payload'][];
  override: EventOf<'MATCH_END'>['payload'] | null;
  awards: Partial<Record<EventOf<'AWARD_OVERRIDE'>['payload']['award'], string>>;
  partnershipAward?: { innings: number; stand: number };
  attempts: EventOf<'BOWL_OUT_ATTEMPT'>['payload'][];
}
export class MatchState {
  readonly match: Match;
  readonly #initial: MatchConfig;
  readonly #events: readonly MatchEvent[];
  constructor(match: Match, initial: MatchConfig, events: readonly MatchEvent[]) {
    this.match = match;
    this.#initial = initial;
    this.#events = events;
  }
  get initialConfig() {
    return this.#initial;
  }
  get events() {
    return this.#events;
  }
}
export type Failure = { ok: false; code: string; reason: string; failedEventId?: string };
export type ReplayResult = { ok: true; state: MatchState } | Failure;
export function failure(code: string, reason: string, failedEventId?: string): Failure {
  return { ok: false, code, reason, ...(failedEventId === undefined ? {} : { failedEventId }) };
}
export function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
export function fresh(config: MatchConfig): Match {
  return {
    config: copy(config),
    toss: null,
    innings: [],
    penalties: {},
    subs: [],
    override: null,
    awards: {},
    attempts: [],
  };
}
