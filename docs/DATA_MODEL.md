# Data Model

The same logical schema lives in two places:
- **Mobile:** SQLite (Drizzle `sqlite-core`), `apps/mobile/src/db/schema.ts`
- **Cloud:** Postgres on Neon (Drizzle `pg-core`), `apps/api/src/db/schema.ts`. It adds `owner_user_id` and server timestamps.

Conventions: `id TEXT` (uuid v7) PK · `created_at`, `updated_at` INTEGER epoch ms · `deleted_at` (soft delete, needed for sync) · `version INTEGER` (bumped on every local update) · `device_id` of the last writer. Enums stored as TEXT with zod validation.

## Entities
```
players
  id, name, nickname, avatar_color, photo_uri, jersey_no, phone (optional, private),
  batting_hand ('R'|'L'), bowling_style, role ('BAT'|'BOWL'|'AR'|'WK'),
  claimed_by_user_id (cloud), created_at, updated_at, deleted_at, version

player_aliases                  -- result of merging duplicates
  alias_player_id PK, primary_player_id, merged_at, undo_until

teams
  id, name, short_name (3–4 chars), color, logo_uri, home_venue_id, ...meta

team_players                    -- reusable roster (many-to-many)
  team_id, player_id, default_role, is_default_captain, is_default_keeper, PK(team_id, player_id)

venues
  id, name, city, venue_type ('STADIUM'|'GROUND'|'TURF'|'BOX'|'GULLY'|'INDOOR'|'BEACH'|'OTHER'), lat, lng, ...meta

tournaments
  id, name, format ('LEAGUE'|'KNOCKOUT'|'GROUPS_KO'|'CUSTOM'), double_round_robin BOOL,
  default_overs, default_rules_json, points_json ({win:2,tie:1,nr:1,loss:0}),
  tiebreak_order_json, start_date, end_date, status ('DRAFT'|'LIVE'|'DONE'), ...meta

tournament_teams
  tournament_id, team_id, group_name NULL, seed NULL, withdrawn BOOL

fixtures
  id, tournament_id, round ('GROUP'|'QF'|'SF'|'FINAL'|'R1'...), group_name, match_no,
  team_a_id, team_b_id (NULL = TBD from bracket), scheduled_at, venue_id, match_id NULL, status

matches
  id, tournament_id NULL, fixture_id NULL, title,
  format ('LIMITED_OVERS'|'SINGLE_BATTING'|'SUPER_OVER_ONLY'),
  overs_per_innings, rules_json (MatchRules snapshot), venue_id, venue_type, ball_type,
  team_a_id, team_b_id, status ('SETUP'|'LIVE'|'INNINGS_BREAK'|'COMPLETED'|'ABANDONED'),
  result_json (derived cache), started_at, completed_at,
  scorer_device_id, scorer_lease_until (cloud), share_code (for live viewers), ...meta

match_squads
  match_id, team_id, player_id, is_captain, is_vice_captain, is_keeper,
  is_common BOOL, bats_for_both BOOL, bowls_for_both BOOL, added_mid_match BOOL,
  PK(match_id, team_id, player_id)

match_events                    -- APPEND ONLY. Never update/delete.
  id PK, match_id, seq INTEGER, type TEXT, payload_json TEXT, created_at, device_id,
  synced_at NULL,
  UNIQUE(match_id, seq), INDEX(match_id, seq)
```

## Derived caches (rebuildable from events at any time)
```
performances                    -- one row per player per team per match (common players get 2)
  match_id, player_id (primary after alias resolve), team_id, tournament_id,
  venue_type, ball_type, overs_per_innings, match_date, is_super_over BOOL, result ('W'|'L'|'T'|'NR'),
  -- batting
  batted BOOL, runs, balls, fours, sixes, dots_faced, out BOOL, dismissal_kind, batting_position,
  -- bowling
  legal_balls, runs_conceded, wickets, maidens, dots, wides, no_balls, bpo,
  -- fielding
  catches, keeper_catches, stumpings, run_outs_direct, run_outs_assist,
  -- awards
  potm_points, awards_json,
  PK(match_id, player_id, team_id, is_super_over)
  INDEX(player_id, match_date), INDEX(tournament_id), INDEX(team_id)

team_match_results              -- for points tables & team stats
  match_id, team_id, tournament_id, opponent_id, result, runs_for, balls_faced_for_nrr,
  runs_against, balls_bowled_for_nrr, won_toss, batted_first, match_date

match_state_snapshots (optional perf)
  match_id, last_seq, state_json   -- speeds up resume of very long matches
```

## Sync tables (mobile only)
```
outbox    id, table_name, row_id, op ('UPSERT'|'EVENT'), payload_json, created_at, attempts, last_error
sync_meta key, value          -- last_pull_cursor, device_id, user_id
```

## Rebuild rules
- `rebuildMatchCache(matchId)`: replay → delete+insert that match's `performances` + `team_match_results` rows (caches are the ONLY place we delete).
- Run it on: match complete, reopen/edit after complete, player merge/unmerge, alias change.
- `rebuildAll()` exists for migrations and debugging (Settings → Advanced).

## Postgres extras (cloud)
- `users`, `sessions`, `accounts`, `verification` (Better Auth tables)
- `owner_user_id` on every syncable table + a `collaborators` table (tournament co-scorers)
- `server_seq BIGSERIAL` on every table for pull cursors
- Row-level filtering in API queries by `owner_user_id` / collaborator membership
