# Edge Cases. Each one needs a test (`EC-xxx`)

Format: **ID: situation → expected behaviour**

## Input mistakes & corrections
- **EC-001** Tapped 4, meant 6 (last ball) → Undo, tap 6. Or long-press the ball → Edit → 6. Totals, SR, bowler figures and the 4s/6s counts all update.
- **EC-002** A mistake 3 balls ago → Edit that ball. Later balls stay; replay recalculates strike for all following balls.
- **EC-003** An edit makes a later ball invalid (e.g. a dot turned into a wicket) → reject with "Ball 5.4 conflicts: striker X is already out" and offer "Undo all after this ball".
- **EC-004** Undo across an over boundary → the over reopens, the NEW_OVER bowler selection is undone, and the "pick bowler" prompt goes away.
- **EC-005** Undo across the innings break → innings 1 reopens and the target is cleared.
- **EC-006** Undo 10 times then Redo 10 times → identical state.
- **EC-007** Redo after recording a new ball → not allowed (the redo stack is cleared).
- **EC-008** Wrong batter on strike → "Swap strike" (SET_STRIKER), undoable.
- **EC-009** Wrong bowler selected for an over that's already started → Change bowler: either edit NEW_OVER (all balls go to the new bowler) or CHANGE_BOWLER from now on. The UI asks which.
- **EC-010** Match completed, then an error is spotted → Reopen match → edit → result & awards recomputed → career caches rebuilt.
- **EC-011** App killed / phone dies mid-match → reopen → exact same state, including open prompts.
- **EC-012** Double tap on a run button → debounce (300 ms) so only one ball is recorded.

## Extras combos
- **EC-013** Wide + 0 → 1 run (rules.wideRuns), not a legal ball, no ball faced.
- **EC-014** Wide + batters ran 2 → 3 wides, all charged to the bowler. completedRuns=2 → no swap.
- **EC-015** Wide that runs to the boundary → wideRuns + 4 wides, no swap.
- **EC-016** No-ball + hit for 6 → 1 nb + 6 to batter, ball faced, bowler charged 7, next ball free hit.
- **EC-017** Wide + stumping → valid; wicket to the bowler; 1 wide added.
- **EC-018** No-ball + bowled → not allowed (validation error "Can't be bowled on a no-ball").
- **EC-019** No-ball + run out while running 1 → 1 nb + 1 run (batRuns or byes, the user picks), run out valid.
- **EC-020** No-ball + 2 byes → nb charged to bowler, 2 byes not.
- **EC-021** Free hit followed by a wide → the next ball is still a free hit.
- **EC-022** Free hit + caught → not allowed. Free hit + run out → allowed.
- **EC-023** Overthrows: ran 1, overthrow to the boundary → batRuns 5, completedRuns 1 → swap. Not a boundary 4 for the batter's 4s count.
- **EC-024** 4 byes to the boundary → team +4, batter balls +1, no batter runs, no 4s count.
- **EC-025** Gully: wideRebowl = false → the wide counts as a legal ball in the over.
- **EC-026** Gully: wideRuns = 0 → a wide adds nothing but a re-bowl (still shown as WD in the over strip).
- **EC-027** Penalty runs (default 5): if awarded to the batting team → add to the current total. If awarded to the fielding team → add to that team's own innings total (its next innings if it hasn't batted yet, or its completed innings if it already batted, which changes the target). Shown in extras as "pen".
- **EC-028** Byes disabled (gully) → hide the B/LB buttons.

## Wickets
- **EC-029** Caught: new batter on strike (default). With the old rule + crossed=true → the non-striker takes strike.
- **EC-030** Run out at the non-striker's end after 1 completed run → correct end logic (§7 of the engine spec).
- **EC-031** Run out of the non-striker on a wide → valid; 1 wide counts.
- **EC-032** Wicket on the last ball of the over → new batter in, then the end-of-over swap applies.
- **EC-033** Run out with 0 runs but the batters crossed → the user picks the end. The engine trusts `end`.
- **EC-034** Retired hurt → not a wicket, batter can return later; shows "retired hurt" on the scorecard.
- **EC-035** Retired out → counts as a wicket, not to the bowler.
- **EC-036** retireAtRuns = 25 reached → non-blocking prompt "Retire Adan? (25 rule)". If confirmed → RETIRE NOT_OUT_RULE; that player can return when everyone else is out.
- **EC-037** Custom dismissal "hit the wall" credited to the bowler → counts in bowler wickets.
- **EC-038** LBW disabled → the LBW option is hidden.
- **EC-039** Hat-trick across two overs (same bowler, consecutive deliveries by that bowler, wides/no-balls in between don't break it) → hat-trick badge.
- **EC-040** Stumped/caught by a sub fielder → "c sub (Name) b X". Fielding stats credited to the sub player's career with a `asSub` flag.

## Teams & players
- **EC-041** Uneven teams (7 vs 8) → all-out thresholds per team.
- **EC-042** Common player bats for both teams → two separate innings in one match; career: matches +1 (not 2), innings +2.
- **EC-043** Common player bowls for both → appears in both bowling lists; can't bowl consecutive overs within the same innings only (innings are separate anyway).
- **EC-044** Common player batting for team A while also fielding for B in the same innings → not allowed (they are batting). The engine excludes the current batters from fielder/bowler pickers.
- **EC-045** Two common players → supported (an array).
- **EC-046** Last man standing → the last batter continues alone; no strike swaps; run-out possible at either end; all out when they're dismissed.
- **EC-047** Single-batting match → no non-striker ever; all out = all batters dismissed; no rotation.
- **EC-048** Late player added mid-innings → available as the next batter / fielder; max wickets recomputed.
- **EC-049** A player is in both team squads by mistake (not marked common) → block at setup with "Mark as common player?"
- **EC-050** Duplicate players (same person twice) → Merge tool: pick the primary, all references remap via `player_aliases`, caches rebuilt, undoable for 7 days.
- **EC-051** Two different players with the same name → allowed; disambiguate with nickname + avatar colour + jersey number.
- **EC-052** 2-a-side or 1-a-side → allowed (single batting is required when 1 player).

## Overs & bowling
- **EC-053** No eligible bowler (everyone bowled their max / only one bowler) → relax the rules with a warning, never a dead end.
- **EC-054** Bowler injured mid-over → CHANGE_BOWLER; balls split between the two bowlers; no maiden for either.
- **EC-055** 5-ball or 8-ball overs → overs display "2.4" means 2 overs + 4 balls of 5; economy normalised per 6 balls in career stats, per-over-length in the match card (see stats doc).
- **EC-056** Overs reduced mid-innings 2 (rain) with a manual revised target → result text says "(revised target)".
- **EC-057** Overs reduced below already-bowled overs → validation error.
- **EC-058** maxOversPerBowler doesn't divide evenly (e.g. 5 overs, 5 bowlers max 1) → just enforce it per bowler.

## Results
- **EC-059** Tie → super over (if enabled). Super over stats stored separately; excluded from career stats by default.
- **EC-060** Super over tied again → repeat or tie stands per rules.
- **EC-061** Chasing team wins on a no-ball/wide → still "won by N wickets", balls left computed from legal balls.
- **EC-062** Target reached mid-over → innings ends immediately; no "next bowler" prompt.
- **EC-063** Team all out with overs remaining → NRR uses full overs quota.
- **EC-064** Abandoned before any ball → no stats except "matches" (excluded from career totals by default).
- **EC-065** Conceded match → winner set, stats up to that point count.

## Tournament
- **EC-066** Odd number of teams in a round robin → byes in the fixtures.
- **EC-067** Points tie → order: points → wins → NRR → head-to-head → most wickets taken (configurable).
- **EC-068** A fixture result edited after the table was computed → the table recomputes.
- **EC-069** A team withdraws mid-tournament → its remaining fixtures marked walkover/void per setting.
- **EC-070** Min-qualification filters for leaderboards (e.g. best SR needs ≥ 30 balls) → configurable, shown as a footnote.

## Sync & devices
- **EC-071** Offline all day, 5 matches scored → sync when online, idempotent (re-sending doesn't duplicate).
- **EC-072** Two devices try to score the same match → only the scorer-lock holder can write; others watch.
- **EC-073** Scorer handover while the first device is offline → the server rejects late events from the old scorer; the app shows "Scoring moved to X's phone" and keeps its local copy as a read-only fork for export.
- **EC-074** Player edited on two devices → last-write-wins per row (updatedAt, then deviceId tiebreak).
- **EC-075** Clock skew between devices → ordering by per-match `seq`, never by wall clock.
- **EC-076** App updated with a schema migration mid-match → the migration preserves events; the resumed match is identical.

## Accounts & backup
EC-081 … EC-089 are defined in ACCOUNTS_AND_BACKUP.md.

## UX
- **EC-077** Very long names → truncate with ellipsis on the scoring screen, full name on the scorecard.
- **EC-078** Large font accessibility setting → scoring grid still fits (buttons shrink text, not size).
- **EC-079** Tap "End match" by accident → confirm dialog (the only confirm on the scoring screen besides retire).
- **EC-080** Screen rotation / split screen → scoring locked to portrait; other screens adapt.
