import { qualifies, type CareerFilters, type CareerRow, type TeamRow } from 'engine';
import type { Connection } from './storage';
import type { Player } from './squad';

type NamedEntry = { id: string; name: string };
export function careerDirectory(db: Connection, selected: string) {
  const players = db.all<NamedEntry>(
    'select id,name from players p where deleted_at is null and not exists (select 1 from player_aliases a where a.alias_player_id=p.id and a.deleted_at is null) order by name collate nocase,id',
  );
  const teams = db.all<NamedEntry>(
    'select id,name from teams where deleted_at is null order by name collate nocase,id',
  );
  const id = players.find((p) => p.id === selected)?.id ?? players[0]?.id;
  const player = id
    ? db.all<Pick<Player, 'id' | 'name' | 'nickname' | 'role' | 'avatar_color' | 'photo_uri'>>(
        'select id,name,nickname,role,avatar_color,photo_uri from players where id=?',
        id,
      )[0]
    : undefined;
  return { players, teams, player };
}
export function playerRows(db: Connection, f: CareerFilters, id?: string) {
  const conditions: string[] = [],
    params: string[] = [];
  if (id) {
    conditions.push('player_id=?');
    params.push(id);
  }
  if (f.teamId) {
    conditions.push('team_id=?');
    params.push(f.teamId);
  }
  if (!f.includeSuperOvers) conditions.push('is_super_over=0');
  const sql =
    'select figures_json from performances' +
    (conditions.length ? ' where ' + conditions.join(' and ') : '');
  return db
    .all<{ figures_json: string }>(sql, ...params)
    .map((r) => JSON.parse(r.figures_json) as CareerRow)
    .filter((r) => qualifies(r, f));
}
export function teamRows(db: Connection, f: CareerFilters) {
  return db
    .all<{ result_json: string }>('select result_json from team_match_results')
    .map((r) => JSON.parse(r.result_json) as TeamRow)
    .filter((r) => qualifies(r, f));
}
