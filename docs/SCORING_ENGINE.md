# Scoring Engine Spec (`packages/engine`)

This is the most important file in the project. If the engine is right, everything else is just display.

## 1. Core idea: event sourcing
A match is a **list of events**. The current state is always:
```ts
state = replay(config, events)   // pure function
```
We never store "current score" as truth. That makes undo, redo, editing old balls, crash recovery and sync all simple and bug-free.

## 2. Match config (fixed at match creation; changes only via events)
```ts
type MatchConfig = {
  matchId: string
  format: 'LIMITED_OVERS' | 'SINGLE_BATTING' | 'SUPER_OVER_ONLY'
  oversPerInnings: number            // e.g. 6
  rules: MatchRules
  teams: [TeamInMatch, TeamInMatch]
  venueType: 'STADIUM'|'GROUND'|'TURF'|'BOX'|'GULLY'|'INDOOR'|'BEACH'|'OTHER'
  ballType: 'LEATHER'|'SEASON'|'TENNIS'|'TAPE_TENNIS'|'RUBBER'|'PLASTIC'|'OTHER'
  tournamentId?: string; fixtureId?: string
}
type TeamInMatch = {
  teamId: string
  squad: { playerId: string; isCaptain?: boolean; isViceCaptain?: boolean; isKeeper?: boolean }[]
}
// Common players appear in BOTH squads and are listed here:
type CommonPlayer = { playerId: string; batsForBoth: boolean; bowlsForBoth: boolean }
```

### MatchRules (every gully/box/ICC difference lives here)
```ts
type MatchRules = {
  ballsPerOver: number                 // 6 (allow 4,5,8)
  maxOversPerBowler: number | null     // null = unlimited
  allowConsecutiveOvers: boolean       // false in ICC
  wideRuns: number                     // 1 (gully often 1 or 0)
  noBallRuns: number                   // 1
  wideRebowl: boolean                  // true: wide is not a legal ball
  noBallRebowl: boolean                // true
  freeHitOnNoBall: boolean             // true
  lbwAllowed: boolean                  // gully often false
  byesAllowed: boolean; legByesAllowed: boolean
  lastManStanding: boolean             // last batter bats alone
  singleBatting: boolean               // only one batter at the crease at all times
  retireAtRuns: number | null          // e.g. 25 → prompt to retire (retired-not-out, may return at end)
  retireAtBalls: number | null
  newBatterOnStrikeAfterCatch: boolean // true (2022 Laws); false = use 'crossed'
  penaltyRunsValue: number             // 5
  tieBreaker: 'TIE' | 'SUPER_OVER' | 'SUPER_OVER_REPEAT' | 'BOWL_OUT'
  superOverWickets: number             // 2 (gully: 1)
  countSuperOverInCareerStats: boolean // false
  customDismissals: CustomDismissal[]  // gully: "hit the wall", "one-tip-one-hand", "six = out"
  powerplayOvers: number | null        // for phase analysis only
  trialBall: boolean                   // first ball is a trial: not counted (no event needed, just UI hint)
}
type CustomDismissal = { code: string; label: string; creditBowler: boolean; needsFielder: boolean; allowedOn: DeliveryKind[] }
```
Presets in `rules/presets.ts`: `ICC_STANDARD`, `GULLY` (no LBW, consecutive overs allowed, max overs null, LMS on), `BOX_CRICKET` (balls per over 6, wideRuns 1, retireAtRuns option). Users can edit any field.

## 3. Event envelope
```ts
type MatchEvent = {
  id: string            // uuid v7 (device-generated, idempotent for sync)
  matchId: string
  seq: number           // per-match increasing integer
  type: EventType
  payload: unknown      // validated by a zod schema per type
  createdAt: number
  deviceId: string
}
```

## 4. Event types
| Type | Payload | Notes |
|---|---|---|
| `TOSS` | `{ winnerTeamId, decision: 'BAT'|'BOWL' }` | |
| `INNINGS_START` | `{ battingTeamId, strikerId, nonStrikerId: string|null, bowlerId, isSuperOver?: boolean }` | nonStriker null in single batting/LMS |
| `BALL` | see §5 | the main one |
| `NEW_OVER` | `{ bowlerId }` | after over completes |
| `CHANGE_BOWLER` | `{ bowlerId, reason?: 'INJURY'|'OTHER' }` | mid-over. Remaining balls go to the new bowler |
| `BATTER_IN` | `{ batterId, end: 'STRIKER'|'NON_STRIKER' }` | after a wicket/retirement |
| `SET_STRIKER` | `{ strikerId }` | manual swap / fix |
| `RETIRE` | `{ batterId, kind: 'HURT'|'OUT'|'NOT_OUT_RULE' }` | HURT and NOT_OUT_RULE can return later |
| `RETURN_BATTER` | `{ batterId, end }` | retired-hurt returns |
| `PENALTY` | `{ toTeamId, runs }` | default rules.penaltyRunsValue |
| `ADD_PLAYER` | `{ teamId, playerId }` | late arrival |
| `SUB_FIELDER` | `{ teamId, playerId, replacing? }` | fielding only |
| `CHANGE_OVERS` | `{ oversPerInnings, revisedTarget?: number }` | rain/light reduction |
| `RULES_CHANGED` | `{ patch: Partial<MatchRules> }` | rare. Applies from that point on |
| `END_INNINGS` | `{ reason: 'DECLARED'|'CONCEDED'|'MANUAL' }` | normal ends are derived, not events |
| `MATCH_END` | `{ kind: 'ABANDONED'|'NO_RESULT'|'CONCEDED', winnerTeamId? }` | normal results are derived |
| `AWARD_OVERRIDE` | `{ award: AwardCode, playerId }` | manual POTM etc. |
| `UNDO` | `{ targetEventId }` | voids target |
| `REDO` | `{ targetEventId }` | un-voids target |
| `EDIT_EVENT` | `{ targetEventId, newPayload }` | correct any past event |
| `REOPEN_MATCH` | `{}` | allow edits after completion |

## 5. BALL payload
```ts
type DeliveryKind = 'LEGAL' | 'WIDE' | 'NO_BALL'
type BallPayload = {
  delivery: DeliveryKind
  batRuns: number            // runs credited to the batter (LEGAL or NO_BALL only), incl. overthrows
  byes: number               // LEGAL or NO_BALL
  legByes: number            // LEGAL or NO_BALL
  wideRunsRan: number        // extra runs ran/boundary on a WIDE (on top of rules.wideRuns)
  isBoundary: boolean        // the scoring shot reached the boundary (4/6 off bat, or 4 byes/wides)
  completedRuns?: number     // runs physically run (for strike). Default: isBoundary ? 0 : batRuns+byes+legByes+wideRunsRan
  wicket?: {
    kind: DismissalKind | string   // string = custom dismissal code
    outBatterId: string
    fielderId?: string             // caught/run out/stumped
    fielder2Id?: string            // run-out assist (optional)
    isSubFielder?: boolean
    end?: 'STRIKER'|'NON_STRIKER'  // run out: which end the wicket was broken at
    crossed?: boolean              // only used if newBatterOnStrikeAfterCatch=false
  }
  shot?: { x: number; y: number }  // wagon wheel 0..1 normalized (optional)
}
type DismissalKind = 'BOWLED'|'CAUGHT'|'LBW'|'RUN_OUT'|'STUMPED'|'HIT_WICKET'|'HIT_TWICE'|'OBSTRUCTING'|'TIMED_OUT'|'RETIRED_OUT'
```
The bowler, striker and non-striker are **not** stored in the payload. They are derived from state at that point in the replay, which keeps edits consistent.

## 6. How a ball changes the state (the arithmetic)
```
wideExtra   = delivery==WIDE    ? rules.wideRuns   + wideRunsRan : 0
noBallExtra = delivery==NO_BALL ? rules.noBallRuns              : 0
teamRuns   += batRuns + byes + legByes + wideExtra + noBallExtra

batter.runs  += batRuns
batter.balls += (delivery != WIDE) ? 1 : 0          // no-ball counts as a ball faced
batter.4s/6s += isBoundary && batRuns==4/6 (and no byes on that ball)

bowler.runsConceded += batRuns + wideExtra + noBallExtra   // byes & leg-byes NOT charged
legal = delivery==LEGAL || (delivery==WIDE && !rules.wideRebowl) || (delivery==NO_BALL && !rules.noBallRebowl)
bowler.legalBalls += legal ? 1 : 0
bowler.dots += (legal && bowler-charged runs == 0 && byes==0 && legByes==0) ? 1 : 0
bowler.wides += delivery==WIDE ? 1 : 0;  bowler.noBalls += delivery==NO_BALL ? 1 : 0

extras.w += wideExtra; extras.nb += noBallExtra; extras.b += byes; extras.lb += legByes
```
- **Maiden:** a completed over of `ballsPerOver` legal balls by one bowler with 0 runs charged to the bowler (byes/leg-byes allowed). A bowler change mid-over means no maiden for either bowler.
- **Free hit:** the next delivery after a no-ball (if `freeHitOnNoBall`). It stays a free hit if that delivery is a wide or no-ball.
- **Bowler wicket credit:** BOWLED, CAUGHT, LBW, STUMPED, HIT_WICKET, plus custom dismissals with `creditBowler`. Not credited: RUN_OUT, HIT_TWICE, OBSTRUCTING, TIMED_OUT, RETIRED_OUT.
- **Team wickets:** every dismissal counts, including RETIRED_OUT. RETIRE HURT / NOT_OUT_RULE does **not** count.

### Allowed dismissals per delivery
| Delivery | Allowed |
|---|---|
| LEGAL | all (LBW only if `lbwAllowed`) |
| LEGAL on a free hit | RUN_OUT, OBSTRUCTING, HIT_TWICE |
| WIDE | STUMPED, RUN_OUT, HIT_WICKET, OBSTRUCTING |
| NO_BALL | RUN_OUT, OBSTRUCTING, HIT_TWICE |
| custom | per `allowedOn` |

## 7. Strike rotation
1. After a ball: if `completedRuns` is odd → swap.
2. Wicket:
   - CAUGHT and `newBatterOnStrikeAfterCatch` → the new batter takes strike. Otherwise use `crossed`.
   - RUN_OUT → first apply the `completedRuns` swap, then the batter at `end` is out and the new batter goes to **that end**.
   - Others → the new batter takes the out batter's end (striker's end).
3. End of over (legal balls == ballsPerOver) → swap, applied **after** steps 1–2.
4. `singleBatting` or only one batter left (LMS) → no swapping at all. The non-striker is null and run-outs can happen at either end.
5. `SET_STRIKER` overrides everything. The UI shows "Swap strike" for when real life differs from the calculation.

## 8. Innings end (derived)
An innings ends when any of these happens:
- **All out:** `notOutAtCrease + availableToBat < requiredAtCrease`, where `requiredAtCrease` = 1 if (`singleBatting` or `lastManStanding`) else 2. `availableToBat` excludes the dismissed, RETIRED_OUT, and retired-hurt players who haven't returned (they *may* return, so the UI asks "Retired-hurt X can return, bring them back or end innings?").
- **Overs done:** legal balls == oversPerInnings × ballsPerOver
- **Target reached** (2nd innings)
- `END_INNINGS` event

Batting squad for team T = T's squad + common players with `batsForBoth`. A common player gets **separate innings records per team** in the same match (tagged with `teamId`).

Bowling eligibility for the next over: in the fielding squad (common players only if `bowlsForBoth`), not the previous over's bowler (unless `allowConsecutiveOvers`), overs < `maxOversPerBowler`. If **no one** is eligible, relax the consecutive rule and show a warning (a gully reality, never a dead end).

## 9. Result (derived)
- Target = 1st-innings runs + 1 (or `revisedTarget`).
- Chasing team reaches target → **won by N wickets** (N = max possible wickets − wickets lost), with "X balls left".
- Innings 2 ends at target − 1 → **Tie** → per `tieBreaker`, start a super over (`INNINGS_START{isSuperOver}`): the team that batted second bats first, `ballsPerOver` balls, `superOverWickets` wickets. A tied super over → repeat if `SUPER_OVER_REPEAT`; otherwise the tie stands.
- Otherwise → **won by N runs**.
- `MATCH_END` overrides: Abandoned / No result / Conceded.
- If overs were reduced and a revised target was given → "won by N runs (revised target)".

## 10. Undo / Redo / Edit (replay algorithm)
```
1. Read events sorted by seq.
2. Collect UNDO/REDO/EDIT meta-events and compute for each target: voided? (last UNDO vs REDO wins), current payload (last EDIT).
3. Fold the reducer over non-meta, non-voided events with their latest payload.
4. If any event fails validation during the fold → return { ok:false, failedEventId, reason }.
```
- **Undo** targets the latest non-voided *undoable* event (BALL, NEW_OVER, CHANGE_BOWLER, BATTER_IN, SET_STRIKER, RETIRE, RETURN_BATTER, PENALTY, END_INNINGS, INNINGS_START). Repeated undo walks backwards, even across the innings break.
- **Redo** is only available if nothing new was added after the undo (the redo stack clears on a new event).
- **Edit:** the UI offers it on any BALL. Before saving, run a full replay with the edit; if a later event becomes invalid (e.g. you turned a ball into a wicket, so the next ball's striker no longer exists), show the conflict and offer "Undo everything after this ball" instead.
- **Edit after completion** requires `REOPEN_MATCH`, then the stats caches are rebuilt.
- Edits/undos must also re-check pending prompts (e.g. undoing the 6th ball cancels the "pick next bowler" sheet).

## 11. Prompts (what the UI must ask next)
`nextPrompts(state)` returns an ordered list:
`NEED_TOSS`, `NEED_OPENERS`, `NEED_NEW_BATTER`, `NEED_NEW_BOWLER`, `RETIRE_SUGGESTED` (retireAtRuns hit), `RETURN_RETIRED_OR_END`, `INNINGS_BREAK`, `SUPER_OVER_START`, `MATCH_COMPLETE`.
The scoring buttons are disabled while a blocking prompt is open (BALL validation also enforces this).

## 12. Engine public API
```ts
replay(config, events): ReplayResult            // { ok, state } | { ok:false, ... }
applyEvent(state, event): ReplayResult          // incremental
validate(state, event): ValidationResult
nextPrompts(state): Prompt[]
eligibleBowlers(state): { playerId; eligible: boolean; reason?: string }[]
scorecard(state): Scorecard
liveSummary(state): { score, wickets, overs, crr, rrr?, need?, ballsLeft?, projected[], partnership, thisOver[] }
analysis(state): { worm, manhattan, runRate, partnerships, fow, phases, extras, wagon? }
result(state): MatchResult | null
awards(state, overrides): MatchAwards
performances(state): PlayerMatchPerformance[]  // feeds career stats
commentary(state): CommentaryLine[]
formatOvers(legalBalls, ballsPerOver): string   // 27 balls, 6 bpo → "4.3"
```

## 13. Testing
- Unit tests per rule + every `EC-xxx` in EDGE_CASES.md
- **Golden fixtures:** complete real matches as event JSON + expected scorecards (write at least: a 20-over ICC match, a 6-over gully match with a common player, a single-batting match, a tied match with a super over, a match with reduced overs, a match with retired hurt + last man standing)
- Property tests (fast-check): random valid event streams → invariants hold (team runs == sum of batter runs + extras + penalties; bowler runs + byes + legbyes + penalties == team runs; legal balls ≤ quota; undo(n) then redo(n) == original state)

## Phase 1 event contract clarifications
The executable config and envelope schemas are in `packages/shared/src/match-config.ts` and `match-event.ts`. Config includes `commonPlayers[]` with `homeTeamId`. A player's home side retains eligibility when a cross-team flag is off. IDs use UUID v7 and event sequence numbers start at one.

- `DISMISS_WITHOUT_DELIVERY { batterId, end, kind: 'TIMED_OUT' }` dismisses an incoming batter at a vacant end. Use RETIRE for a retirement.
- `BOWL_OUT_ATTEMPT { teamId, bowlerId, hit }` records one attempt. The chasing side takes the first attempt. Set the initial attempts per side with `rules.bowlOutAttempts`.
- `rules.allowQuotaFallback` permits a warned over-quota selection after consecutive-over relaxation is exhausted. A custom dismissal can opt into a free hit with `allowedOnFreeHit`.
- Run-outs use the dismissed player's identity and the broken end, including when the batters crossed without completing a run. On a wide free hit apply both dismissal restrictions.
- EDIT_EVENT can replace a BALL or NEW_OVER payload. A REOPEN_MATCH authorizes a correction on a finished match. Persist the append-only log and call replay on restore. The returned state's match field contains the scoring projection and its events accessor retains the audit history.
