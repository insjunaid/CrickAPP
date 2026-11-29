# Decisions Log

| Date | Decision | Why |
|---|---|---|
| 2026-11-27 | TS backend (Hono) instead of FastAPI | One shared scoring engine for phone + server |
| 2026-11-27 | Event-sourced scoring | Reliable undo/edit, crash safety, conflict-free sync |
| 2026-11-27 | App never connects to Neon directly | DB credentials would leak from the app bundle |
| 2026-11-27 | No-account first; sign-in optional; backup files for everyone | Gully users often won't sign up. Backups protect their data anyway |
| 2026-11-27 | Place the monorepo beside CLAUDE.md in the supplied project directory | Workspace commands, CI, and the existing relative documentation paths share one root. |
| 2026-11-27 | Use Expo SDK 58's supported native package versions and TypeScript 6.0.3 | The Expo template specifies TypeScript 6.0 and the current typescript-eslint peer range excludes TypeScript 7. The lockfile records the compatible versions. |
| 2026-11-27 | Bundle Inter and Barlow Condensed with the mobile app | The first Home screen can display both families in airplane mode. |
| 2026-11-27 | Verify the Android development build on a GitHub-hosted Linux emulator | The development PC has no Android SDK or device. The emulator can open Home in airplane mode with Metro connected over adb and capture each theme. |
| 2026-11-27 | Store a common player's home team and per-discipline permissions in the config. Require the single-batting rule for that format. | Each side's eligible roster and wicket margin can be reconstructed even for uneven teams. |
| 2026-11-27 | A run-out names the dismissed batter and broken end independently. Apply the over-end swap last. Free-hit restrictions carry across a wide. | Crossing without a completed run and stumping on a free-hit wide need unambiguous outcomes. |
| 2026-11-27 | Offer a retired batter's return before closing an otherwise exhausted innings. Keep penalty extras in the team total once and adjust defending margins from the effective target. | Retirement, penalties and rain can change who may bat or what constitutes a win. |
| 2026-11-27 | Permit edits to BALL and NEW_OVER. Undo one scoring event at a time and reopen completed matches before editing. | Historical corrections can reassign an entire over and identify the first incompatible later event. |
| 2026-11-27 | Relax consecutive-over restrictions with a warning when necessary. Gully and box presets also permit quota fallback. Keep over length fixed within each pair of innings. | Small squads can continue scoring and recorded over labels stay reproducible. |
| 2026-11-27 | Record timed out as DISMISS_WITHOUT_DELIVERY and record each BOWL_OUT_ATTEMPT. Default to five alternating attempts per side, then matched sudden-death pairs. | Both outcomes require events independent of a scored delivery. |
| 2026-11-27 | Use the published 2022 World Cup final and five independently scored local examples as golden matches. | Historical gully scorebooks were unavailable. Each fixture records its provenance and expected scorecard. |
| 2026-11-27 | Keep the original match configuration and event IDs when merging players. Resolve aliases for roster display and rebuild performance rows transactionally. | Historical scorecards remain reproducible, and undo restores the separate career records. |
| 2026-11-27 | Back up the source tables in a SHA-256 checked ZIP, including avatar image data. Exclude derived caches and device-local settings. | An offline restore can rebuild stats and show photos on another device while retaining its own device identity. |
| 2026-11-27 | Check for a rolling backup after local writes and on foreground, with one successful copy per 24 hours and five retained copies. | Guest squads are protected before a first match is completed, and match completion uses the same backup schedule. |
| 2026-11-28 | Retain a shared export in the app cache until a later export cleans copies older than 24 hours. | Android recipients can open the file after the system share sheet closes. |
| 2026-11-29 | Persist match, squad snapshots, toss and opening selection in one SQLite transaction. Validate each subsequent command against the engine and check the expected last event before appending. | A restart restores the committed score and a stale scorer cannot overwrite a later delivery. |
| 2026-11-29 | Corrections append an edit, with a reopen event in the same transaction for completed matches. | Invalid downstream deliveries roll back the entire correction. |
| 2026-11-29 | The Android acceptance match uses both six-over innings from the illustrative gully ledger, with a shared player selected through the normal wizard. | This gives the airplane-mode test an independent expected score of 24/0 against 12/0 and a 12-run win. |
| 2026-11-29 | Use Victory Native 42.0.1 with Expo SDK 58's Shopify Skia 2.14.0. | Victory Native 43 switched to another Skia package and requires a newer native runtime. |
| 2026-11-29 | Allow a partnership override to carry an optional innings and stand index alongside its player ID. Validate both against replayed partnerships. | The scorer can distinguish repeat stands. Existing player-only events replay as recorded. |
| 2026-11-29 | Render result cards and scorecard PDFs locally and open the OS share sheet. Record optional shot locations as corrections to a committed delivery. | Scoring, export and analysis work offline, and dismissing shot capture leaves the score intact. |
| 2026-11-29 | Count each selected squad member once per completed match, including players who did not bat or bowl. A common player may have two batting innings. A 10-match streak requires appearances in ten consecutive completed fixtures for one team. | Distinct appearances, innings and missed fixtures have different meanings for career records. |
| 2026-11-29 | Use UTC match-start year for career filters and 18 legal balls as the default economy qualification. Keep abandoned matches and super-over figures opt-in. | Archived matches have stable year boundaries and bowlers from mixed over lengths have a comparable minimum. |
