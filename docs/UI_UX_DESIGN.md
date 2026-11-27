# UI / UX Design

## 1. Feel
"Night match under floodlights." Dark, calm surfaces, one bright accent, and big confident numbers. Premium means **fast, smooth, uncluttered**, not flashy. Every screen should be usable with one thumb.

## 2. Design tokens (`packages/ui/tokens.ts`)
### Colours. Dark (default)
| Token | Hex | Use |
|---|---|---|
| bg | `#0A0E13` | app background |
| surface | `#121820` | cards |
| surfaceRaised | `#1A222D` | sheets, buttons |
| border | `#25303D` | hairlines |
| text | `#F2F5F8` | primary text |
| textMuted | `#8A97A6` | labels |
| primary | `#C8F31D` (floodlight lime) | main CTA, active states |
| onPrimary | `#0A0E13` | text on primary |
| four | `#3B82F6` | 4s |
| six | `#F5B700` | 6s (gold) |
| wicket | `#F04452` | wickets, destructive |
| extra | `#F59E0B` | wides/no-balls |
| dot | `#5B6775` | dot balls |
| success | `#22C55E` | wins |

**Light** theme: bg `#F6F8FA`, surface `#FFFFFF`, text `#0A0E13`, primary darkened to `#5E7F00` for contrast.
**Sunlight** theme: pure white/black, all text ≥ 7:1 contrast, +15% button sizes, no subtle greys.

### Type
- UI: **Inter** (400/500/600/700)
- Scoreboard numbers: **Barlow Condensed** 600/700, `fontVariant: ['tabular-nums']`
- Scale: 12 / 14 / 16 / 20 / 24 / 32 / 48 / 72 (main score)

### Space, shape, motion
- 4-pt grid; screen padding 16; card radius 16; sheet radius 24; pill radius 999
- Scoring buttons: min **64×64 dp**, gap 8; everything else min 48 dp
- Motion (Reanimated): 200 ms ease-out standard, spring for sheets; the score number rolls up; a ball pill pops into the over strip; six → gold shimmer; wicket → red edge flash. Respect "Reduce motion".
- Haptics: light = run, medium = boundary, heavy = wicket, success = match won, selection = picker ticks

### Components (build these first, in `components/`)
`ScoreHeader`, `BallButton`, `ModifierChip` (WD/NB/B/LB), `OverStrip` (ball pills: `•` dot, `1`, `4` blue, `6` gold, `W` red, `wd`/`nb` amber), `BatterCard`, `BowlerCard`, `PlayerAvatar` (photo or colour + initials), `PlayerPicker` (search + recent + "add new"), `StatTile`, `Segmented`, `Chip`, `Sheet`, `Toast` (with action), `EmptyState`, `Skeleton`, `ChartCard`.

## 3. Navigation
Bottom tabs: **Home · Matches · Tournaments · Squad · Stats**. A floating "Start match" button sits on Home and Matches.

## 4. Key screens & flows

### Onboarding
3 short slides → a big **"Start scoring"** button (no account). Below it, a small text link: "Sign in to back up to the cloud (optional)". Never ask for login before the first match.

### Home
- A "Resume live match" card (if any) at the top
- Big **Start match** button + "Rematch: Tigers vs Lions" chip
- Recent matches (result cards), Live tournaments, My quick stats (if a player is linked)

### Start match wizard (each step one screen; progress bar; target < 60 s)
1. **Type**: Quick match · Single batting · Super over · From tournament
2. **Teams**: pick saved teams or create inline ("Team A" / "Team B" defaults)
3. **Squads**: tap to select players; "+ Add players" with comma-separated quick add; long-press → C / VC / WK; "Common player" toggle (shows a ⇄ badge) with "bats for both / bowls for both"
4. **Settings**: overs chips; venue type as illustrated cards (Stadium, Ground, Turf, Box, Gully, Indoor, Beach); ball type chips; rules preset (ICC / Gully / Box / Custom) → "Edit rules" sheet with grouped toggles and one-line explanations
5. **Toss**: a 3D coin flip animation (tap to flip, call heads/tails) OR "Toss already done" → winner → Bat / Bowl
6. **Openers**: striker, non-striker (hidden in single batting), opening bowler → **Start**

### Live scoring (the most important screen)
```
┌──────────────────────────────────────┐
│ Tigers  87/3   (9.4)         ↶ Undo   │  ← ScoreHeader (sticky)
│ CRR 9.0 · Need 42 off 14 · RRR 18.0  │
├──────────────────────────────────────┤
│ ● Adan*   34 (21)  4s 3  6s 2        │  ← tap card = swap strike
│   Ravi    12 (10)                    │
│ Bowler  Kiran  1.4-0-14-1            │
│ This over:  1  •  4  wd  W  ·        │  ← long-press a ball = edit
├──────────────────────────────────────┤
│   [ 0 ]   [ 1 ]   [ 2 ]              │
│   [ 3 ]   [ 4 ]   [ 6 ]              │  ← BallButtons (64dp+)
│ [WD] [NB] [BYE] [LB]  [ 5+ ]         │  ← modifiers + custom runs
│ [        OUT        ]  [ ⋯ More ]    │  ← More: retire, penalty, change bowler, swap, end innings
└──────────────────────────────────────┘
```
- **Modifiers:** tap WD/NB/BYE/LB → it highlights → tap a run button to complete (`NB` then `4` = no-ball + 4 off the bat; `WD` then `0` = plain wide). Tap again to cancel. With NB active, a small toggle switches "off bat / byes / leg byes".
- **OUT** → bottom sheet: dismissal grid (only the valid options for this delivery) → fielder picker (if needed) → run-out: "Which end?" + "Runs completed" → next batter picker (with "retired hurt X can return" shown at the top if relevant).
- After each ball: a toast "FOUR · Adan 34(21)" with **Undo** for 4 s. The header Undo is always there too.
- Over complete → a bowler picker sheet (recent bowlers first, overs bowled shown, ineligible greyed with the reason).
- Free hit → an amber "FREE HIT" banner.
- Keep the screen awake; lock to portrait; no confirm dialogs except End match / Retire out.
- Top-right menu: Scorecard (quick peek sheet), Match settings, Share live.

### Innings break
Big target card ("Lions need 128 off 60 balls · RRR 12.8"), top performers of innings 1, "Start 2nd innings" → openers + bowler.

### Result
Confetti, winner banner, result text, an **awards carousel** (POTM card with photo/avatar + stat line + "why"), buttons: Share result card · Full scorecard · Rematch.

### Match summary (tabs)
Summary · Scorecard · Overs (ball-by-ball commentary) · Graphs (Worm, Manhattan, Run rate, Partnerships, Extras, Phases, Wagon wheel) · Awards. Charts: tap for a tooltip; swipe between innings.

### Player profile
Hero: avatar, name, nickname, role, team chips, badges row. Filter bar (team, tournament, venue type, ball type, format, year). Tabs: Overview (key tiles + form strip of last 5 + charts) · Batting · Bowling · Fielding · Matches · Teams (team-wise table) · Vs (head-to-head).

### Team profile
Record, win % donut, by venue type, toss impact, top run scorers / wicket takers, recent form, squad.

### Tournament
Header (name, dates, status). Tabs: Fixtures (grouped by round, "Score now" on today's games) · Table (points table with NRR + qualification line) · Stats (leaderboards with tabs) · Awards · Teams. Knockout bracket view.

### Squad tab
Players / Teams segmented; search; sort; multi-select merge (players).

### Settings
Theme (Dark / Light / Sunlight / System), default rules preset, haptics, wagon-wheel capture on/off, language, **Backup** (status line "Last backup: 3 days ago", Export, Import, Restore auto-backup), **Account** (Sign in / Synced status / Sign out / Delete account), about.

## 5. UX rules
- Never more than 2 taps for any common scoring action
- Never type during a live match except names (always offer recent picks first)
- Every destructive action is undoable instead of hidden behind "Are you sure?"
- Show reasons, not errors ("Kiran bowled the last over")
- Empty states with one clear action
- Skeletons, not spinners, for lists
- All copy short and friendly; cricket terms as Indian/global players use them
- Shared images: branded 1080×1350 card (WhatsApp/Instagram friendly)
