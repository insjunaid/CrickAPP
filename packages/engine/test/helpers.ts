import {
  applyEvent,
  ICC_STANDARD,
  replay,
  type MatchState,
  type MatchConfig,
  type MatchRules,
  type BallPayload,
  type MatchEvent,
} from '../src';
export const uid = (n: number) => '01800000-0000-7000-8000-' + n.toString(16).padStart(12, '0');
export const [A, B, a, b, c, d, x, y, z, w] = [1, 2, 11, 12, 13, 14, 21, 22, 23, 24].map(uid) as [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];
export function config(rules: Partial<MatchRules> = {}, overs = 20): MatchConfig {
  return {
    matchId: uid(100),
    oversPerInnings: overs,
    venueType: 'GROUND',
    ballType: 'TENNIS',
    format: 'LIMITED_OVERS',
    commonPlayers: [],
    rules: { ...ICC_STANDARD, ...rules },
    teams: [
      { teamId: A, squad: [a, b, c, d].map((playerId) => ({ playerId })) },
      { teamId: B, squad: [x, y, z, w].map((playerId) => ({ playerId })) },
    ],
  };
}
export const dot: BallPayload = {
  delivery: 'LEGAL',
  batRuns: 0,
  byes: 0,
  legByes: 0,
  wideRunsRan: 0,
  isBoundary: false,
};
export const wicket = (
  kind: string,
  outBatterId = a,
  extra: Partial<NonNullable<BallPayload['wicket']>> = {},
) => ({ kind, outBatterId, ...extra });
type Payloads = { [E in MatchEvent as E['type']]: E['payload'] };
export class Game {
  state: MatchState;
  constructor(
    readonly config: MatchConfig = globalConfig(),
    open = true,
  ) {
    const res = replay(config, []);
    if (!res.ok) throw Error(res.reason);
    this.state = res.state;
    if (open) {
      this.add('TOSS', { winnerTeamId: A, decision: 'BAT' });
      this.open(
        A,
        a,
        config.rules.singleBatting ? null : b,
        x,
        config.format === 'SUPER_OVER_ONLY',
      );
    }
  }
  get i() {
    return this.state.match.innings.at(-1)!;
  }
  get log() {
    return this.state.events;
  }
  event<K extends MatchEvent['type']>(type: K, payload: Payloads[K]) {
    const seq = this.log.length + 1;
    return {
      id: uid(1000 + seq),
      matchId: this.config.matchId,
      seq,
      createdAt: seq,
      deviceId: uid(200),
      type,
      payload,
    };
  }
  add<K extends MatchEvent['type']>(type: K, payload: Payloads[K]) {
    const e = this.event<K>(type, payload),
      r = applyEvent(this.state, e);
    if (!r.ok) throw Error(r.reason);
    this.state = r.state;
    return e.id;
  }
  open(
    team: string,
    striker: string,
    nonStriker: string | null,
    bowler: string,
    superOver = false,
  ) {
    return this.add('INNINGS_START', {
      battingTeamId: team,
      strikerId: striker,
      nonStrikerId: nonStriker,
      bowlerId: bowler,
      isSuperOver: superOver,
    });
  }
  ball(p: Partial<BallPayload> = {}) {
    return this.add('BALL', { ...dot, ...p });
  }
  invalid(p: Partial<BallPayload>) {
    return applyEvent(this.state, this.event('BALL', { ...dot, ...p }));
  }
  undo(id: string) {
    return this.add('UNDO', { targetEventId: id });
  }
  redo(id: string) {
    return this.add('REDO', { targetEventId: id });
  }
  edit(id: string, p: Partial<BallPayload>) {
    return this.add('EDIT_EVENT', { targetEventId: id, newPayload: { ...dot, ...p } });
  }
}
const globalConfig = config;
