# Architecture

## Big picture
```
┌──────────────── Phone (works 100% offline) ────────────────┐
│  Screens (Expo Router)                                      │
│     │ read                     │ user taps                  │
│  Selectors / hooks  ◄──────  Commands (recordBall, undo…)   │
│     │                          │                            │
│  packages/engine (pure TS): replay(events) → MatchState     │
│     │                          │ append event               │
│  SQLite (Drizzle): match_events, players, teams, caches     │
│     │ outbox                                                 │
└─────┼───────────────────────────────────────────────────────┘
      │ when online (optional, signed-in users)
┌─────▼──────── apps/api (Hono, Node) ────────────────────────┐
│  auth (Better Auth) · /sync push/pull · live match feed      │
│  same packages/engine → recompute stats & leaderboards        │
│  Drizzle → Neon Postgres                                      │
└───────────────────────────────────────────────────────────────┘
```

## Monorepo
```
apps/
  mobile/
    app/                      # Expo Router routes
      (tabs)/index.tsx        # Home
      (tabs)/matches.tsx
      (tabs)/tournaments.tsx
      (tabs)/squad.tsx        # players & teams
      (tabs)/stats.tsx
      match/new/*             # setup wizard steps
      match/[id]/score.tsx    # live scoring
      match/[id]/summary.tsx  # scorecard/graphs/awards tabs
      player/[id].tsx
      team/[id].tsx
      tournament/[id]/*
    src/
      db/        schema.ts, client.ts, migrations/, repositories/
      commands/  recordBall.ts, undo.ts, editBall.ts … (validate → append event)
      hooks/     useMatchState, usePlayerStats, …
      stores/    zustand (scoring UI state: pending modifier, sheets)
      sync/      outbox, pull, scheduler
      components/ (ScoreHeader, BallButton, OverStrip, PlayerAvatar, Sheet…)
      charts/    Worm, Manhattan, RunRate, Partnerships, WagonWheel
      theme/     tokens, ThemeProvider
      i18n/
  api/
    src/ routes/, db/schema.ts, auth.ts, sync/, jobs/recomputeStats.ts
packages/
  engine/
    src/
      types.ts            # MatchConfig, MatchRules, MatchEvent, MatchState
      rules/presets.ts    # ICC, GULLY, BOX
      reducer.ts          # applyEvent(state, event) — pure
      replay.ts           # resolves UNDO/REDO/EDIT then folds the reducer
      validate.ts         # canApply(state, event) → ok | error reason
      prompts.ts          # nextPrompts(state): NEED_BOWLER, NEED_BATTER, …
      result.ts           # match result + margins
      scorecard.ts        # batting/bowling/fielding/extras/FOW/partnerships
      analysis.ts         # worm, manhattan, phases, run rates
      stats/career.ts     # aggregate performances across matches
      stats/tournament.ts # points table, NRR, leaderboards
      awards.ts           # POTM points + all awards
      format.ts           # formatOvers, dismissalText, commentary
    test/ fixtures/*.json (golden full matches), *.test.ts
  shared/ zod schemas (events, entities, API DTOs), constants
```

## The data flow for one ball
1. User taps `4`. The command builds a `BALL` event.
2. `validate(state, event)`: if invalid, show the reason (e.g. "Select next batter first").
3. Insert into `match_events` inside a SQLite transaction (plus an outbox row if sync is on).
4. Recompute state with the cached replay (incremental: apply just the new event to the last state; full replay only on UNDO/EDIT).
5. UI re-renders from the new `MatchState`. Haptic + toast with Undo.
6. On match completion: write `performances` cache rows (batting/bowling/fielding per player per match) for fast career queries.

## Layers & rules
- **engine**: zero dependencies except zod types from `shared`. 100% deterministic.
- **commands**: the only place that writes events.
- **repositories**: the only place that runs SQL.
- **screens/components**: no SQL, no cricket math.
- **stats caches** (`performances`, `team_match_results`) are rebuilt by `rebuildMatchCache(matchId)`. Run it after completion, after reopen/edit, and after a player merge.

## Performance targets
- Full replay of a 50-over match (~650 events) in < 20 ms on a mid-range Android
- Scoring tap → UI update < 50 ms
- Career stats for a player with 500 matches < 150 ms (via the performances cache + indexes)
- App cold start < 2 s

## Error handling
- Engine returns typed errors (`{ ok: false, code: 'BOWLER_CONSECUTIVE_OVER', message }`). Never throw for user mistakes.
- Corrupt/invalid replay (e.g. after an edit): reject the edit and explain which later ball conflicts.
- Global error boundary + Sentry. The scoring screen autosaves before every render path (events are already persisted).
