import {
  integer,
  text,
  sqliteTable,
  primaryKey,
  index,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';
const id = () => text().primaryKey();
const meta = () => ({
  created_at: integer().notNull(),
  updated_at: integer().notNull(),
  deleted_at: integer(),
  version: integer().notNull(),
  device_id: text().notNull(),
});
export const players = sqliteTable('players', {
  id: id(),
  name: text().notNull(),
  nickname: text(),
  avatar_color: text().notNull(),
  photo_uri: text(),
  jersey_no: text(),
  phone: text(),
  batting_hand: text({ enum: ['R', 'L'] }),
  bowling_style: text(),
  role: text({ enum: ['BAT', 'BOWL', 'AR', 'WK'] }),
  ...meta(),
});
export const player_aliases = sqliteTable('player_aliases', {
  alias_player_id: text()
    .primaryKey()
    .references(() => players.id),
  primary_player_id: text()
    .notNull()
    .references(() => players.id),
  merged_at: integer().notNull(),
  undo_until: integer().notNull(),
  ...meta(),
});
export const venues = sqliteTable('venues', {
  id: id(),
  name: text().notNull(),
  city: text(),
  venue_type: text().notNull(),
  ...meta(),
});
export const teams = sqliteTable('teams', {
  id: id(),
  name: text().notNull(),
  short_name: text().notNull(),
  color: text().notNull(),
  logo_uri: text(),
  home_venue_id: text().references(() => venues.id),
  ...meta(),
});
export const team_players = sqliteTable(
  'team_players',
  {
    team_id: text()
      .notNull()
      .references(() => teams.id),
    player_id: text()
      .notNull()
      .references(() => players.id),
    default_role: text(),
    is_default_captain: integer().notNull().default(0),
    is_default_keeper: integer().notNull().default(0),
    ...meta(),
  },
  (t) => [primaryKey({ columns: [t.team_id, t.player_id] })],
);
export const tournaments = sqliteTable('tournaments', {
  id: id(),
  name: text().notNull(),
  format: text().notNull(),
  double_round_robin: integer().notNull().default(0),
  default_overs: integer().notNull(),
  default_rules_json: text().notNull(),
  points_json: text().notNull(),
  tiebreak_order_json: text().notNull(),
  start_date: integer(),
  end_date: integer(),
  status: text().notNull(),
  ...meta(),
});
export const tournament_teams = sqliteTable(
  'tournament_teams',
  {
    tournament_id: text()
      .notNull()
      .references(() => tournaments.id),
    team_id: text()
      .notNull()
      .references(() => teams.id),
    group_name: text(),
    seed: integer(),
    withdrawn: integer().notNull().default(0),
    ...meta(),
  },
  (t) => [primaryKey({ columns: [t.tournament_id, t.team_id] })],
);
export const fixtures = sqliteTable('fixtures', {
  id: id(),
  tournament_id: text()
    .notNull()
    .references(() => tournaments.id),
  round: text().notNull(),
  group_name: text(),
  match_no: integer().notNull(),
  team_a_id: text().references(() => teams.id),
  team_b_id: text().references(() => teams.id),
  scheduled_at: integer(),
  venue_id: text().references(() => venues.id),
  match_id: text(),
  status: text().notNull(),
  ...meta(),
});
export const matches = sqliteTable('matches', {
  id: id(),
  title: text().notNull(),
  config_json: text().notNull(),
  started_at: integer(),
  completed_at: integer(),
  ...meta(),
});
export const match_squads = sqliteTable(
  'match_squads',
  {
    match_id: text()
      .notNull()
      .references(() => matches.id),
    team_id: text()
      .notNull()
      .references(() => teams.id),
    player_id: text()
      .notNull()
      .references(() => players.id),
    is_captain: integer().notNull().default(0),
    is_vice_captain: integer().notNull().default(0),
    is_keeper: integer().notNull().default(0),
    is_common: integer().notNull().default(0),
    bats_for_both: integer().notNull().default(0),
    bowls_for_both: integer().notNull().default(0),
    added_mid_match: integer().notNull().default(0),
    ...meta(),
  },
  (t) => [primaryKey({ columns: [t.match_id, t.team_id, t.player_id] })],
);
export const match_events = sqliteTable(
  'match_events',
  {
    id: id(),
    match_id: text()
      .notNull()
      .references(() => matches.id),
    seq: integer().notNull(),
    type: text().notNull(),
    payload_json: text().notNull(),
    created_at: integer().notNull(),
    device_id: text().notNull(),
  },
  (t) => [uniqueIndex('event_sequence').on(t.match_id, t.seq)],
);
export const performances = sqliteTable(
  'performances',
  {
    match_id: text()
      .notNull()
      .references(() => matches.id),
    player_id: text().notNull(),
    team_id: text().notNull(),
    innings: integer().notNull(),
    is_super_over: integer().notNull(),
    runs: integer().notNull(),
    balls: integer().notNull(),
    wickets: integer().notNull(),
    figures_json: text().notNull(),
  },
  (t) => [index('player_matches').on(t.player_id, t.match_id)],
);
export const team_match_results = sqliteTable(
  'team_match_results',
  {
    match_id: text()
      .notNull()
      .references(() => matches.id),
    team_id: text().notNull(),
    result_json: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.match_id, t.team_id] })],
);
export const settings = sqliteTable('settings', {
  key: text().primaryKey(),
  value: text().notNull(),
});
