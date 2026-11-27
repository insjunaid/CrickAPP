# Stats & Awards: every formula

All raw values are integers (runs, balls). Divide only for display. Show `—` when the denominator is 0.

## 1. Display helpers
- Overs: `formatOvers(legalBalls, bpo)` → `${floor(b/bpo)}.${b%bpo}` (with 6 bpo, 27 → "4.3")
- Over-as-decimal for maths: `legalBalls / bpo`
- Rates to 2 decimals; averages to 2; SR to 2 (show 1 on compact cards)

## 2. Batting (per innings → aggregated for career)
| Stat | Formula |
|---|---|
| Innings | batted at least 1 ball OR was dismissed without facing (e.g. run out non-striker) |
| Not outs | innings ended not out, retired hurt, or retired not-out (rule) |
| Runs, Balls, 4s, 6s | sums |
| Highest score | max runs; append `*` if not out |
| Average | runs / dismissals |
| Strike rate | runs / balls × 100 |
| 30s / 50s / 100s | innings with 30–49 / 50–99 / 100+ (thresholds configurable for short formats: e.g. 25/50) |
| Ducks | dismissed with 0 runs (golden duck = 1st ball) |
| Boundary % | (4s×4 + 6s×6) / runs × 100 |
| Dot % | dot balls faced / balls × 100 |
| Dismissal breakdown | counts by kind |

## 3. Bowling
| Stat | Formula |
|---|---|
| Overs | legal balls (display in the match's bpo) |
| Runs | bowler-charged runs (bat runs + wides + no-ball runs) |
| Wickets | credited dismissals only |
| Maidens | see the engine spec |
| Economy (match card) | runs / (legalBalls / bpo) |
| Economy (career) | runs / legalBalls × 6 (normalised to 6-ball overs so mixed formats compare fairly) |
| Average | runs / wickets |
| Strike rate | legalBalls / wickets |
| Best bowling (BBI) | most wickets, then fewest runs |
| 3W / 5W hauls | innings with ≥3 / ≥5 wickets |
| Dots, Wides, No-balls | sums |
| Hat-tricks | see EC-039 |

## 4. Fielding
Catches (keeper catches separately), stumpings, run outs (direct = sole fielder; assisted = fielder2), dropped catches (P2, optional input).

## 5. Team
- W / L / T / NR / Abandoned, Win %, by venue type, by ball type, toss won → win %, batting first vs chasing win %
- Highest / lowest totals, biggest win by runs / wickets
- Team-wise player breakdown: group career stats by `teamId`

## 6. Career filters
Every career query takes: `{ teamId?, tournamentId?, venueType?, ballType?, oversBucket? ('≤5','6–10','11–20','21+'), year?, includeSuperOvers=false, includeAbandoned=false }`
Implementation: aggregate from the `performances` cache table with indexes on `(player_id, ...)`.

**Common player rule:** "Matches" counts distinct matchIds. "Innings" counts each batting innings (a common player can have 2 in one match).

## 7. Partnerships
Runs (incl. extras) and balls between wicket falls for the pair at the crease; each batter's contribution. A retired-hurt exit ends the partnership. Single batting: "partnership" = individual stint.

## 8. Live match numbers
- CRR = runs / (legalBalls / bpo)
- RRR = (target − runs) / (ballsLeft / bpo)
- Need: "need {target−runs} off {ballsLeft} balls"
- Projected (1st innings): at CRR, CRR+1, CRR+2 for remaining overs
- Phases (for analysis): powerplay = first `rules.powerplayOvers` (default ≈ 30% of overs, rounded), death = last ≈ 20%, middle = the rest

## 9. Net Run Rate (tournaments)
```
NRR = (Σ runs scored / Σ overs faced) − (Σ runs conceded / Σ overs bowled)
overs = legalBalls / bpo
```
- If a team is **all out**, count the **full quota** of overs for that innings (faced and, for the opponent, bowled).
- Reduced-overs matches: use the reduced quota.
- Abandoned/No result: excluded. Super overs: excluded.
- Points default: Win 2, Tie 1, NR 1, Loss 0 (configurable).
- Table order: Points → Wins → NRR → Head-to-head → configurable.

## 10. Player-of-the-Match points (auto, can be overridden)
Points per player in a match (super over excluded unless the rules say otherwise):

**Batting**
- +1 per run, +1 per four (bonus), +2 per six (bonus)
- Milestones (scaled for short matches, see below): 25 runs +4, 50 +8, 100 +16 (only the highest milestone reached)
- SR bonus (min 10 balls or 20% of team balls): SR ≥ 200 +6, 150–199 +4, 130–149 +2; SR < 70 −2
- Duck (dismissed, 0 runs) −2

**Bowling**
- +25 per wicket, +8 bonus for bowled/LBW/hit-wicket
- 3W +4, 4W +8, 5W+ +16
- +12 per maiden, +1 per dot ball
- Economy bonus (min 1 over): econ ≤ 5 +6, ≤ 6 +4, ≤ 7 +2; ≥ 12 −4 (normalised to 6-ball overs)

**Fielding**
- Catch +8, stumping +12, direct run out +12, assisted run out +6

**Context**
- Winning team multiplier ×1.10
- Short-match scaling: if overs ≤ 10, milestones become 15/25/50 and the SR min-balls becomes 6

**POTM** = highest points. Tie-break: winning team → more wickets → more runs → better SR.

Store each player's breakdown so the UI can show *why* they won ("42(18), 2/14").

## 11. Match awards (computed)
| Award | Rule |
|---|---|
| Player of the Match | points above |
| Best Batter | most runs → higher SR → fewer balls |
| Best Bowler | most wickets → fewer runs → lower econ |
| Most Sixes / Most Fours | count → fewer balls |
| Best Economy | lowest econ, min max(1 over, 20% of bowler quota) |
| Highest Strike Rate | min balls as in POTM |
| Best Fielder | fielding points |
| Most Dot Balls | bowler dots |
| Best Partnership | highest partnership runs |

## 12. Tournament awards & leaderboards
Leaderboards (each with a min-qualification footnote): Most runs, Most wickets, Most sixes, Most fours, Highest score, Best bowling figures, Best batting avg (≥3 innings), Best SR (≥30 balls), Best economy (≥3 overs), Most catches, Most dismissals (WK), Most POTMs, Most 50s.

Awards: **Player of the Tournament** (sum of POTM points), Best Batter (most runs), Best Bowler (most wickets → econ), Most Sixes, Best Fielder, Best Keeper, Fair-play (P2, manual).

## 13. Badges (P1)
First 25 / 50 / 100, 3-wicket haul, 5-wicket haul, hat-trick, 6 sixes in an over, maiden over, 10-match streak, Player of the Match ×5, ×10.
