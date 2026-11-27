# PitchPro — Agent Instructions

> PitchPro is a working name. Rename it everywhere when the real name is decided.

A premium, **offline-first** cricket scoring and stats app for phones (Android + iOS). It covers everything from gully and box cricket up to proper ground matches and tournaments.

## Read these first, in this order
1. `docs/PRD.md`: what we're building and why
2. `docs/TECH_STACK.md`: the locked tech choices (don't swap them without asking)
3. `docs/ARCHITECTURE.md`: monorepo layout, layers, data flow
4. `docs/SCORING_ENGINE.md`: **the heart of the app**. Cricket rules, events, undo/edit
5. `docs/EDGE_CASES.md`: every weird situation the engine must handle (each one is a test)
6. `docs/STATS_AND_AWARDS.md`: every formula (SR, avg, economy, NRR, POTM points…)
7. `docs/DATA_MODEL.md`: SQLite + Postgres schema
8. `docs/ACCOUNTS_AND_BACKUP.md`: no-account-first mode, backup files, optional sign-in
9. `docs/OFFLINE_SYNC.md`: how local-first + cloud sync works
10. `docs/API.md`: backend endpoints
11. `docs/UI_UX_DESIGN.md`: design system, screens, flows
12. `docs/ROADMAP.md`: build order and the "done" criteria for each phase

## Golden rules (never break these)
1. **The scoring engine is pure TypeScript** in `packages/engine`: no React, no DB, no network, no `Date.now()` inside reducers. Same input means the same output, every time.
2. **Never compute cricket numbers in UI components.** Screens only render what the engine and stats selectors return.
3. **Match events are append-only.** Never UPDATE or DELETE a row in `match_events`. Undo, redo and corrections are *new* events (`UNDO`, `REDO`, `EDIT_EVENT`).
4. **All derived data can be rebuilt.** Scorecards, career stats and leaderboards get recomputed by replaying events. Cached tables are only caches.
5. **Local first.** Every write hits on-device SQLite first and the UI updates right away. The network is optional and never blocks the UI. The app must work fully with no account and no internet.
6. **No database credentials in the app, ever.** The app only talks to our API. Neon is reached only from the server.
7. **Scoring is 1 tap per ball.** Undo is always visible on the scoring screen. Every scoring tap gives haptic feedback.
8. **Rules are config, not code branches.** Gully, box and ICC differences live in a `MatchRules` object (see SCORING_ENGINE.md). Don't hardcode things like "6 balls" or "11 players".
9. TypeScript `strict: true`. No `any`. Validate with zod at every boundary (API, sync, imports, event payloads).
10. **No-account first, sign-in optional.** Every feature (scoring, stats, tournaments, sharing images, backup files) works without an account. Never put a login wall in front of a feature. Sign-in only adds cloud backup, multi-device sync and live links. See `docs/ACCOUNTS_AND_BACKUP.md`.
11. If a rule is unclear, add a toggle to `MatchRules` with a sensible default and note it in `docs/DECISIONS.md`. Don't guess silently.

## Repo layout (pnpm + Turborepo monorepo)
```
apps/mobile      Expo (React Native) app, Expo Router
apps/api         Hono (Node, TypeScript) API, Drizzle + Neon Postgres
packages/engine  Pure TS scoring engine + stats + awards (Vitest, ~100% coverage)
packages/shared  zod schemas, event types, API contracts, shared constants
packages/ui      (optional) shared design tokens
```

## Commands
```
pnpm i                      # install
pnpm dev:mobile             # expo start (dev client)
pnpm dev:api                # hono dev server
pnpm test                   # all tests (turbo)
pnpm --filter engine test   # engine tests (run these constantly)
pnpm lint && pnpm typecheck
pnpm db:generate / db:migrate   # drizzle (mobile sqlite + api pg have separate configs)
```

## Coding conventions
- IDs: UUID v7 (time-sortable), generated on device.
- Timestamps: UTC epoch ms in storage. Format only in the UI.
- Money/precision: none. Cricket math uses integers (balls, runs). Divide only at display time.
- Overs are stored as **legal ball counts**, never as `4.3` floats. Format with `formatOvers(balls, ballsPerOver)`.
- File names: `kebab-case.ts`; components `PascalCase.tsx`.
- State: Zustand for UI/session state, TanStack Query for server data, SQLite (Drizzle + live queries) for local data.
- Each engine rule ships with a test named after the EDGE_CASES.md ID (for example `EC-017 wide + stumping`).

## Definition of done (per feature)
- Engine logic has unit tests, including the related edge cases
- Works in airplane mode
- Works in dark mode and in sunlight (high-contrast) mode
- Survives app kill mid-action (reopen → same state)
- No TypeScript errors, lint clean
- Screens have loading, empty and error states
- Accessibility labels on all tappable elements

## When unsure
Ask before: changing the tech stack, changing the event schema after Phase 1, deleting data, or adding a paid service.
