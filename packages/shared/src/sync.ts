import { z } from 'zod';
import { eventSchema } from './match-event';
import { configSchema } from './match-config';
export const cloudKeys = {
  players: ['id'],
  venues: ['id'],
  teams: ['id'],
  team_players: ['team_id', 'player_id'],
  player_aliases: ['alias_player_id'],
  tournaments: ['id'],
  tournament_teams: ['tournament_id', 'team_id'],
  fixtures: ['id'],
  matches: ['id'],
  match_squads: ['match_id', 'team_id', 'player_id'],
} as const;
export type CloudTable = keyof typeof cloudKeys;
export const cloudTables = Object.keys(cloudKeys) as [CloudTable, ...CloudTable[]];
const id = z.uuidv7(),
  s = z.string(),
  n = z.int(),
  flag = z.union([z.literal(0), z.literal(1)]),
  meta = {
    device_id: id,
    version: n.positive(),
    created_at: n.nonnegative(),
    updated_at: n.nonnegative(),
    deleted_at: n.nullable(),
  };
const shapes = {
  players: {
    id,
    name: s,
    nickname: s.nullable(),
    avatar_color: s,
    photo_uri: s.nullable(),
    jersey_no: s.nullable(),
    phone: s.nullable(),
    batting_hand: s.nullable(),
    bowling_style: s.nullable(),
    role: s.nullable(),
  },
  venues: { id, name: s, city: s.nullable(), venue_type: s },
  teams: {
    id,
    name: s,
    short_name: s,
    color: s,
    logo_uri: s.nullable(),
    home_venue_id: id.nullable(),
  },
  team_players: {
    team_id: id,
    player_id: id,
    default_role: s.nullable(),
    is_default_captain: flag,
    is_default_keeper: flag,
  },
  player_aliases: { alias_player_id: id, primary_player_id: id, merged_at: n, undo_until: n },
  tournaments: {
    id,
    name: s,
    format: s,
    double_round_robin: flag,
    default_overs: n.positive(),
    default_rules_json: s,
    points_json: s,
    tiebreak_order_json: s,
    start_date: n.nullable(),
    end_date: n.nullable(),
    status: s,
  },
  tournament_teams: {
    tournament_id: id,
    team_id: id,
    group_name: s.nullable(),
    seed: n.nullable(),
    withdrawn: flag,
  },
  fixtures: {
    id,
    tournament_id: id,
    round: s,
    group_name: s.nullable(),
    match_no: n,
    team_a_id: id.nullable(),
    team_b_id: id.nullable(),
    scheduled_at: n.nullable(),
    venue_id: id.nullable(),
    match_id: id.nullable(),
    status: s,
  },
  matches: { id, title: s, config_json: s, started_at: n.nullable(), completed_at: n.nullable() },
  match_squads: {
    match_id: id,
    team_id: id,
    player_id: id,
    is_captain: flag,
    is_vice_captain: flag,
    is_keeper: flag,
    is_common: flag,
    bats_for_both: flag,
    bowls_for_both: flag,
    added_mid_match: flag,
  },
};
const schemas = new Map(
  cloudTables.map((table) => [table, z.strictObject({ ...meta, ...shapes[table] })]),
);
export const cloudRow = z
  .object({ table: z.enum(cloudTables), row: z.record(z.string(), z.union([s, n, z.null()])) })
  .superRefine(({ table, row }, ctx) => {
    if (!schemas.get(table)!.safeParse(row).success) {
      ctx.addIssue({ code: 'custom', message: 'Invalid ' + table + ' row' });
      return;
    }
    if (table === 'matches') {
      try {
        if (configSchema.parse(JSON.parse(String(row.config_json))).matchId !== row.id)
          throw Error();
      } catch {
        ctx.addIssue({ code: 'custom', message: 'Invalid match configuration' });
      }
    }
  });
export type CloudRow = z.infer<typeof cloudRow>;
export const rowKey = ({ table, row }: CloudRow) =>
  cloudKeys[table].map((k) => String(row[k])).join('/');
export const newer = (a: CloudRow['row'], b: CloudRow['row']) =>
  Number(a.updated_at) - Number(b.updated_at) ||
  Number(a.version) - Number(b.version) ||
  (String(a.device_id) > String(b.device_id)
    ? 1
    : String(a.device_id) < String(b.device_id)
      ? -1
      : 0);
export const pushSchema = z
  .object({ deviceId: id, rows: z.array(cloudRow), events: z.array(eventSchema) })
  .refine((p) => p.rows.length + p.events.length <= 200, 'Batch exceeds 200 changes');
export const pullSchema = z.object({
  rows: z.array(cloudRow),
  events: z.array(eventSchema),
  nextCursor: z.string().regex(/^\d+$/),
  hasMore: z.boolean(),
});
export const pushResult = z.object({
  accepted: z.array(s),
  rejected: z.array(z.object({ id: s, reason: z.enum(['NO_SCORER_LEASE', 'INVALID']) })),
  refresh: z.boolean().default(false),
});
export const liveSchema = z.object({ config: configSchema, events: z.array(eventSchema) });
