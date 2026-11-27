# Product Requirements — PitchPro

## 1. Vision
The best way to score any cricket match, from a 3-a-side gully game to a 20-over turf tournament. Scoring takes one tap per ball, every stat is calculated automatically, everything works offline, and it looks and feels premium.

**Design mantra:** *The next ball is 10 seconds away.* Speed beats decoration. One hand, bright sunlight, zero typing.

## 2. Users
- **Gully / street scorer:** 4–8 players a side, odd rules, a "common player" who plays for both teams, often only one batter batting (single batting), patchy internet.
- **Box / turf organiser:** books turfs, runs weekend tournaments, wants points tables, NRR and awards to share on WhatsApp.
- **Club / college captain:** proper ICC-style matches with full scorecards, career stats and season leaderboards.
- **Player:** wants to see their own career stats, form and records.

## 3. Priorities
P0 = MVP must have · P1 = launch · P2 = after launch

### 3.1 Players & Teams
- P0 Create players: name, nickname, avatar (photo or colour + initials), batting hand, bowling style, role (bat/bowl/AR/WK), optional phone/jersey number
- P0 Reusable teams. One player can be in many teams without being duplicated
- P0 Quick-add players while setting up a match (type names separated by commas)
- P0 Captain / vice-captain / wicket-keeper per match
- P1 **Merge duplicate players** (the same person entered twice). All stats combine
- P1 Team logo/colour, home venue
- P2 Claim a player profile with an account (phone OTP)

### 3.2 Match Setup (target: under 60 seconds)
- P0 Match type: **Limited overs**, **Single batting** (one batter at a time, no runner), **Super over only**, **Tournament fixture**
- P0 Overs: preset chips (1, 2, 3, 5, 6, 8, 10, 12, 15, 20, 25, 50) + custom; **balls per over** (default 6; allow 4/5/8)
- P0 Players per side (auto from squad). **Uneven teams are allowed**
- P0 Venue type: **Stadium, Ground, Turf, Box cricket, Gully/Street, Indoor/Nets, Beach, Other**, plus a saved venue name + city
- P0 Ball type: Leather, Season, Tennis, Tape-tennis, Rubber, Plastic, Other
- P0 Rules preset: **Standard (ICC)**, **Gully**, **Box cricket**, **Custom**, each fully editable via toggles (see SCORING_ENGINE.md `MatchRules`)
- P0 **Common player(s)** ("plays for both teams"), with per-player toggles: bats for both / bowls for both
- P0 Toss: animated virtual coin flip OR "toss already done" → winner + elected to bat/bowl
- P0 Openers + opening bowler
- P1 "Rematch" (same teams + settings in 1 tap); remember last settings
- P1 Officials (umpire/scorer names), match notes

### 3.3 Live Scoring
- P0 One-tap buttons: 0, 1, 2, 3, 4, 6, plus a "5/7/custom" sheet
- P0 Extras: Wide, No-ball, Bye, Leg-bye, and combos (NB + runs off bat, NB + byes, Wide + runs ran, Wide + stumping)
- P0 Wicket flow: type → fielder (if needed) → which end / runs completed (run out) → next batter
- P0 **Unlimited Undo + Redo**, always visible. Toast after every ball: "Six recorded · Undo"
- P0 **Edit any earlier ball** (long-press it in the timeline). Everything recalculates
- P0 Auto strike rotation + manual "swap strike"
- P0 Over completion → choose next bowler (ineligible bowlers shown greyed with the reason)
- P0 Change bowler mid-over (injury)
- P0 Retired hurt (can return), retired out, retire-at-X-runs gully rule (auto prompt)
- P0 Last man standing
- P0 Free hit indicator
- P0 Penalty runs (configurable value) to either team
- P0 Live: CRR, RRR, target, "need X off Y", projected score (at CRR and at +1/+2 rpo), partnership, last-wicket info, this over
- P0 Innings break screen: target summary
- P0 Auto result: won by runs / wickets (+ balls left), tie, no result, abandoned
- P0 Super over on tie (configurable; repeat if tied again)
- P1 Reduce overs mid-match (rain/light) + manual revised target
- P1 Add a late-arriving player mid-match
- P1 Substitute fielder (fielding only; stats credited "sub (name)")
- P1 Wagon wheel: optional tap on a field diagram for where the shot went (setting toggle; off by default for speed)
- P1 Shot-type / bowling-line capture is P2

### 3.4 Match Analysis (after and during the match)
- P0 Full scorecard: batting (R, B, 4s, 6s, SR, dismissal text), bowling (O, M, R, W, Econ, 0s, WD, NB), extras breakdown, fall of wickets, did not bat
- P0 Over-by-over timeline with auto commentary text ("4.3 Ravi to Adan, SIX!")
- P0 Graphs: **Worm** (both innings), **Manhattan** (runs/over bars with wicket dots), **Run rate** graph, **Partnerships**, **Extras** split, **Phase split** (powerplay/middle/death, scaled to match length)
- P0 Match awards (auto, editable): Player of the Match, Best Batter, Best Bowler, Most Sixes, Most Fours, Best Economy, Best Fielder, Highest Strike Rate, Most Dot Balls, Best Partnership
- P0 Share: scorecard / result card as an image (WhatsApp ready), and as a PDF
- P1 Wagon wheel per batter (if captured); dot-ball % and boundary %
- P2 Win probability line

### 3.5 Player & Team Analysis
- P0 Career stats: batting, bowling and fielding (see STATS_AND_AWARDS.md)
- P0 **Filters:** all / by team / by tournament / by venue type / by ball type / by match format (overs bucket) / by year
- P0 Team-wise breakdown of a player's career
- P0 Recent form (last 5 innings), highest score, best bowling, milestones (30s/50s/100s, 3W/5W, hat-tricks)
- P1 Head-to-head: batter vs bowler (runs, balls, dismissals)
- P1 Charts: runs per innings bars, dismissal types donut, economy trend
- P1 Team stats: W/L/T/NR, win % by venue type, toss impact (win % batting first vs chasing), top performers, highest/lowest totals
- P1 Badges/achievements (first fifty, hat-trick hero, 6-sixes club…)

### 3.6 Tournaments
- P0 Create: name, dates, venue(s), overs, rules preset, teams
- P0 Formats: **League (round robin, single/double)**, **Knockout**, **Groups + Knockout**, **Custom (manual fixtures)**
- P0 Auto fixtures + manual edit; byes for odd team counts
- P0 Points table: P, W, L, T, NR, Pts, **NRR**, form; configurable points (W=2, T/NR=1 default)
- P0 Leaderboards: Most runs, Most wickets, Most sixes, Most fours, Highest score, Best bowling, Best average, Best SR, Best economy, Most catches, Most POTM
- P0 Tournament awards: Player of the Tournament, Best Batter, Best Bowler, Most Sixes, Best Fielder, plus the per-match awards
- P1 Knockout bracket view; qualification rules (top N per group); tie-break order (points → wins → NRR → head-to-head)
- P2 Share tournament via invite code for co-scorers

### 3.7 Account, Sync & Backup (full spec: ACCOUNTS_AND_BACKUP.md)
- P0 **No-account first:** every core feature works forever with no login, and there is no login wall
- P0 Backup file export/import (Merge or Replace), shared via the OS share sheet
- P0 Auto local backups (last 5) + gentle, dismissible backup reminders
- P1 **Optional** sign-in (Google / phone OTP) → automatic cloud backup + multi-device sync
- P1 Guest → account upgrade uploads all existing local data; merge guest + cloud data safely
- P1 Sign out (keep or remove local data), delete account
- P1 Share a live match link (read-only viewers in the app)
- P1 Hand over scoring to another device (scorer lock)

### 3.8 App-wide
- P0 Dark (default), Light and **Sunlight** (max contrast, bigger buttons) themes
- P0 Keep screen awake while scoring; resume an interrupted match instantly
- P0 Global search (players, teams, matches)
- P1 Languages: English first, Hindi/Kannada/Arabic ready (i18n keys from day 1; RTL-safe layout)
- P1 Onboarding: 3 slides + "Start scoring now"

## 4. Non-goals (v1)
- DLS calculation (manual revised target only)
- Multi-day / two-innings-per-side tests (data model must not block it later)
- Ball-tracking, video
- Public web app

## 5. Lessons from the reference app (CricBase / Legacy XI, Kotlin)
**Worth keeping:** arena + ball type, gully-rules toggle, last man standing, a common player, colour avatars, team-wise player analytics, worm/RR/partnership graphs, an awards set, every ball saved instantly.

**What it lacks and we add:** iOS; tournaments + points table + NRR; single batting mode; *multiple* common players; editing any past ball (it only undoes the last one); a stable undo (it rebuilds strike position by guessing; we derive everything from the event log); retired hurt/out; penalty runs; super over; balls-per-over config; reduced overs; player merge; cloud sync/backup; sharing images/PDF; wagon wheel; filtered career stats.

## 6. Success metrics
- A new user scores their first ball in < 90 s from install
- Median time per ball recorded < 2 s
- 0 data-loss reports (crash/kill mid-match)
- Crash-free sessions > 99.5%
