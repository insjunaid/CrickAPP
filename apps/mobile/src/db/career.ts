import { qualifies, type CareerFilters, type CareerRow, type TeamRow } from 'engine';
import type { Connection } from './storage';
export function playerRows(db: Connection, f: CareerFilters, id?: string) {
  const sql = 'select figures_json from performances' + (id ? ' where player_id=?' : '');
  return db
    .all<{ figures_json: string }>(sql, ...(id ? [id] : []))
    .map((r) => JSON.parse(r.figures_json) as CareerRow)
    .filter((r) => qualifies(r, f));
}
export function teamRows(db: Connection, f: CareerFilters) {
  return db
    .all<{ result_json: string }>('select result_json from team_match_results')
    .map((r) => JSON.parse(r.result_json) as TeamRow)
    .filter((r) => qualifies(r, f));
}
