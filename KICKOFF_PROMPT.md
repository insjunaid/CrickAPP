# Kickoff prompt (paste into your coding agent's chat)

---

You're building **PitchPro** (working name), a premium, offline-first cricket scoring and stats app for Android + iOS. It handles everything from gully cricket to turf tournaments.

**Before writing any code**, read `CLAUDE.md` and then every file in `docs/` in the order CLAUDE.md lists. These docs are the source of truth. The tech stack in `docs/TECH_STACK.md` is locked: Expo (React Native) + TypeScript + Expo Router + SQLite/Drizzle on device, a Hono + Drizzle + Neon Postgres backend, and Better Auth. It's a pnpm + Turborepo monorepo with a shared pure-TS scoring engine.

Non-negotiables:
1. No-account first: the app works 100% offline with no account, forever, with no login wall. SQLite on the phone is the source of truth. Backup file export/import + auto local backups are available to everyone. Sign-in (Better Auth) is optional and only adds cloud backup, multi-device sync and live links (docs/ACCOUNTS_AND_BACKUP.md).
2. Scoring is event-sourced: `match_events` is append-only, and state = `replay(events)`. Undo/redo/edit are new events. Never compute cricket numbers in UI components.
3. Every rule difference (gully/box/ICC) is a toggle in `MatchRules`. Never hardcode 6 balls or 11 players.
4. Every edge case in `docs/EDGE_CASES.md` gets a test named with its ID.
5. Premium UI per `docs/UI_UX_DESIGN.md`: dark floodlight theme, 64dp scoring buttons, haptics, Reanimated motion, one tap per ball, Undo always visible.

Work phase by phase from `docs/ROADMAP.md`. **Start with Phase 0 and Phase 1 only:**
- Set up the monorepo, tooling, CI, design tokens and theme.
- Build `packages/engine` completely (types, rule presets, reducer, replay with UNDO/REDO/EDIT, validation, prompts, result, scorecard, liveSummary, formatOvers, commentary) with Vitest tests. That includes the golden fixture matches and the property tests described in `docs/SCORING_ENGINE.md` §13.

Before you start, reply with:
(a) a short plan for Phase 0–1 with the file list,
(b) any rule in the docs that you think is ambiguous or wrong, with your suggested fix.

Then wait for my OK. After each phase, show me the checklist from ROADMAP.md with ✅/❌, a test summary, and what you logged in `docs/DECISIONS.md`. Don't move to the next phase until I say go.

Use the latest stable versions of all packages and check each library's current docs for setup. Ask me before changing the stack, changing the event schema after Phase 1, or adding any paid service.

---

## Follow-up prompts (one per phase)
- **Phase 2:** "Phase 1 approved. Do Phase 2 (local SQLite + Drizzle + Squad screens + backup file export/import + auto local backups) per ROADMAP.md and ACCOUNTS_AND_BACKUP.md. Build the shared components listed in UI_UX_DESIGN.md §2 first."
- **Phase 3:** "Do Phase 3: setup wizard + live scoring screen exactly as in UI_UX_DESIGN.md §4. Wire everything through commands → engine → SQLite. Add Maestro flows for: full 2-over match, undo across over, edit a past ball, wicket on a wide, single batting, common player."
- **Phase 7:** "Do Phase 7: optional sign-in, sync, guest → account upload and guest + cloud merge per ACCOUNTS_AND_BACKUP.md and OFFLINE_SYNC.md. Prove the app still works fully when signed out."
- **Phase 4–8:** "Do Phase N per ROADMAP.md. Show me screenshots of every new screen in dark + sunlight themes."
- **Bug-fix prompt:** "Bug: <what happened>. Steps: <taps>. Expected: <x>. First write a failing engine test reproducing it (with an EC id if it's a new edge case, and add it to EDGE_CASES.md), then fix."
