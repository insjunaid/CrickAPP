import { replay, matchCareer } from 'engine';
import { configSchema, eventSchema } from 'shared';
import type { Connection } from './storage';
import type { matches, match_events } from './schema';
export function aliasMap(db: Connection) {
  const rows = db.all<{ alias_player_id: string; primary_player_id: string }>(
    'select alias_player_id,primary_player_id from player_aliases where deleted_at is null',
  );
  const edges = new Map(rows.map((r) => [r.alias_player_id, r.primary_player_id]));
  const resolved = new Map<string, string>();
  for (const start of edges.keys()) {
    let id = start;
    const seen = new Set<string>();
    while (edges.has(id)) {
      if (seen.has(id)) throw Error('Player aliases contain a cycle.');
      seen.add(id);
      id = edges.get(id)!;
    }
    resolved.set(start, id);
  }
  return resolved;
}
// Caller holds the write transaction so readers see all old or all new cache rows.
export function rebuild(db: Connection, matchId?: string) {
  const aliases = aliasMap(db);
  const params = matchId ? [matchId] : [];
  const condition = matchId ? ' where match_id=?' : '';
  db.run('delete from performances' + condition, ...params);
  db.run('delete from team_match_results' + condition, ...params);
  for (const m of db.all<typeof matches.$inferSelect>(
    'select * from matches where deleted_at is null' + (matchId ? ' and id=?' : ''),
    ...params,
  )) {
    const cfg = configSchema.parse(JSON.parse(m.config_json));
    if (cfg.matchId !== m.id) throw Error('Match configuration ID mismatch.');
    const events = db
      .all<typeof match_events.$inferSelect>(
        'select * from match_events where match_id=? order by seq',
        m.id,
      )
      .map((r) =>
        eventSchema.parse({
          id: r.id,
          matchId: r.match_id,
          seq: r.seq,
          type: r.type,
          createdAt: r.created_at,
          deviceId: r.device_id,
          payload: JSON.parse(r.payload_json),
        }),
      );
    const state = replay(cfg, events);
    if (!state.ok) throw Error(state.reason);
    const career = matchCareer(state.state, m.started_at ?? m.created_at, aliases);
    for (const p of career.players)
      db.run(
        'insert into performances(match_id,player_id,team_id,innings,is_super_over,runs,balls,wickets,figures_json) values(?,?,?,?,?,?,?,?,?)',
        m.id,
        p.playerId,
        p.teamId,
        p.innings,
        Number(p.superOver),
        p.bat?.runs ?? 0,
        p.bat?.balls ?? 0,
        p.bowl?.wickets ?? 0,
        JSON.stringify(p),
      );
    for (const t of career.teams)
      db.run('insert into team_match_results values(?,?,?)', m.id, t.teamId, JSON.stringify(t));
  }
}
