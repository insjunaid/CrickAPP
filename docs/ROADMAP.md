# Build Roadmap

Build in this order. Don't start a phase until the previous one's checklist passes.

## Phase 0: Foundation
- pnpm + Turborepo monorepo; apps/mobile (Expo, Expo Router, TS strict), apps/api (Hono), packages/engine, packages/shared, packages/ui
- ESLint + Prettier, Vitest, CI (lint, typecheck, test)
- Design tokens + ThemeProvider (dark/light/sunlight) + fonts
- ✅ Done when: `pnpm test` passes in CI, and the app runs on an Android dev build showing a themed placeholder Home.

## Phase 1: Scoring engine (no UI)
- All types, rule presets, reducer, replay with UNDO/REDO/EDIT, validation, prompts, result, scorecard, liveSummary, formatOvers, commentary
- Tests for every EC-001…EC-065 that the engine owns + the 6 golden fixture matches + property tests
- ✅ Done when: coverage ≥ 95% on the engine and every golden scorecard matches exactly.

## Phase 2: Local data + Squad
- SQLite + Drizzle schema & migrations, repositories, WAL mode
- Players & teams CRUD, quick add, avatars, search, merge duplicates
- Backup file export/import (Merge/Replace) + auto local backups (no account needed)
- ✅ Done when: players/teams survive an app restart, a player merge combines records, and EC-081…EC-084 pass.

## Phase 3: Match setup + Live scoring (MVP core)
- Setup wizard (all 6 steps), toss animation, rules editor
- Scoring screen, modifiers, wicket sheet, bowler picker, undo/redo, edit ball, retire, penalty, change bowler, swap strike, LMS, single batting, common players, super over
- Innings break + result screen
- Resume after kill
- ✅ Done when: a real 6-over gully match is scored end-to-end in airplane mode with zero wrong numbers, plus Maestro E2E for the happy path + undo/edit.

## Phase 4: Match analysis + Awards + Share
- Scorecard, overs timeline/commentary, all charts, match awards with the POTM breakdown, share image + PDF
- ✅ Done when: the charts render at 60 fps on a mid-range Android, and the share card looks right on WhatsApp.

## Phase 5: Career stats
- performances cache + rebuild, player & team profiles, filters, leaderboards, head-to-head, badges
- ✅ Done when: stats for a player across 50 seeded matches match the hand-calculated fixtures, and the screen loads < 150 ms.

## Phase 6: Tournaments
- Create, formats, fixture generation, points table + NRR, leaderboards, tournament awards, bracket
- ✅ Done when: an 8-team groups+KO tournament seed produces the correct table/NRR (tested against a hand-made spreadsheet).

## Phase 7: Backend, auth, sync, live share
- Neon (dev/prod branches), Drizzle pg schema, Better Auth (optional sign-in), sync push/pull, guest → account upload, guest + cloud merge, sign out / delete account, scorer lease, live share code
- ✅ Done when: two phones sync correctly after an offline day, duplicate pushes create no duplicates, EC-085…EC-089 pass, and the app still works fully when signed out.

## Phase 8: Polish & release
- Onboarding, i18n scaffolding, accessibility pass, performance pass, Sentry, app icons/splash, EAS Build (Android first, then iOS), Play Store internal testing
- ✅ Done when: crash-free > 99.5% in beta and a first ball is scored < 90 s after install.

## Keep a `docs/DECISIONS.md`
Log every rule ambiguity or trade-off: date, decision, why.
