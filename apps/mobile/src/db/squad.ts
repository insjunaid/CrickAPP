import { z } from 'zod';
import { aliasMap, rebuild } from './cache';
import type { Connection } from './storage';
import type { players, teams } from './schema';
const name = z.string().trim().min(1, 'Enter a name.');
const color = z.string().regex(/^#[a-f0-9]{6}$/i);
const photo = z
  .string()
  .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/)
  .nullable();
export const playerInput = z.object({
  name,
  nickname: z.string().nullable().default(null),
  avatar_color: color.default('#465D74'),
  photo_uri: photo.default(null),
  jersey_no: z.string().nullable().default(null),
  phone: z.string().nullable().default(null),
  batting_hand: z.enum(['R', 'L']).nullable().default(null),
  bowling_style: z.string().nullable().default(null),
  role: z.enum(['BAT', 'BOWL', 'AR', 'WK']).nullable().default(null),
});
export const teamInput = z.object({
  name,
  short_name: z.string().trim().min(1).max(4),
  color,
  logo_uri: photo.default(null),
  home_venue_id: z.uuidv7().nullable().default(null),
});
export type Player = typeof players.$inferSelect;
export type Team = typeof teams.$inferSelect;
export class SquadRepository {
  constructor(
    readonly db: Connection,
    readonly device: string,
    readonly newId: () => string,
    readonly now: () => number = Date.now,
  ) {}
  private save(table: 'players' | 'teams', fields: Record<string, string | null>, id?: string) {
    const now = this.now(),
      keys = Object.keys(fields),
      values = Object.values(fields);
    if (id) {
      if (!this.db.all('select id from ' + table + ' where id=? and deleted_at is null', id).length)
        throw Error('Record is no longer available.');
      this.db.run(
        'update ' +
          table +
          ' set ' +
          keys.map((k) => k + '=?').join(',') +
          ',updated_at=?,version=version+1,device_id=? where id=?',
        ...values,
        now,
        this.device,
        id,
      );
      return id;
    }
    const next = this.newId(),
      row = {
        id: next,
        ...fields,
        created_at: now,
        updated_at: now,
        version: 1,
        device_id: this.device,
      };
    this.db.run(
      'insert into ' +
        table +
        ' (' +
        Object.keys(row).join(',') +
        ') values (' +
        Object.keys(row)
          .map(() => '?')
          .join(',') +
        ')',
      ...Object.values(row),
    );
    return next;
  }
  savePlayer(input: z.input<typeof playerInput>, id?: string) {
    return this.save('players', playerInput.parse(input), id);
  }
  quickAdd(text: string) {
    const names = text
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!names.length) throw Error('Enter one or more player names.');
    return this.db.transaction(() => names.map((name) => this.savePlayer({ name })));
  }
  listPlayers() {
    const aliases = aliasMap(this.db);
    return this.db
      .all<Player>('select * from players where deleted_at is null order by name collate nocase,id')
      .filter((p) => !aliases.has(p.id));
  }
  listTeams() {
    return this.db.all<Team>(
      'select * from teams where deleted_at is null order by name collate nocase,id',
    );
  }
  members(id: string) {
    const active = new Set(this.listPlayers().map((p) => p.id));
    const aliases = aliasMap(this.db);
    return [
      ...new Set(
        this.db
          .all<{ player_id: string }>(
            'select player_id from team_players where team_id=? and deleted_at is null',
            id,
          )
          .map((r) => aliases.get(r.player_id) ?? r.player_id)
          .filter((id) => active.has(id)),
      ),
    ];
  }
  saveTeam(input: z.input<typeof teamInput>, roster: string[], id?: string) {
    return this.db.transaction(() => {
      const active = new Set(this.listPlayers().map((p) => p.id));
      if (roster.some((p) => !active.has(p))) throw Error('Select current squad members.');
      const key = this.save('teams', teamInput.parse(input), id),
        now = this.now(),
        aliases = aliasMap(this.db),
        remaining = new Set(roster);
      for (const row of this.db.all<{ player_id: string }>(
        'select player_id from team_players where team_id=? and deleted_at is null',
        key,
      )) {
        const primary = aliases.get(row.player_id) ?? row.player_id;
        if (!roster.includes(primary))
          this.db.run(
            'update team_players set deleted_at=?,updated_at=?,version=version+1,device_id=? where team_id=? and player_id=?',
            now,
            now,
            this.device,
            key,
            row.player_id,
          );
        remaining.delete(primary);
      }
      for (const player of remaining)
        this.db.run(
          'insert into team_players(team_id,player_id,created_at,updated_at,device_id,version) values(?,?,?,?,?,1) on conflict(team_id,player_id) do update set deleted_at=null,updated_at=excluded.updated_at,version=version+1,device_id=excluded.device_id',
          key,
          player,
          now,
          now,
          this.device,
        );
      return key;
    });
  }
  archive(table: 'players' | 'teams', id: string, undo = false) {
    const now = this.now();
    this.db.run(
      'update ' + table + ' set deleted_at=?,updated_at=?,version=version+1,device_id=? where id=?',
      undo ? null : now,
      now,
      this.device,
      id,
    );
  }
  merge(primary: string, others: string[]) {
    this.db.transaction(() => {
      const active = this.listPlayers().map((p) => p.id);
      if (
        !others.length ||
        others.includes(primary) ||
        ![primary, ...others].every((id) => active.includes(id))
      )
        throw Error('Choose distinct active players.');
      const now = this.now();
      for (const id of new Set(others))
        this.db.run(
          'insert into player_aliases(alias_player_id,primary_player_id,merged_at,undo_until,created_at,updated_at,device_id,version) values(?,?,?,?,?,?,?,1) on conflict(alias_player_id) do update set primary_player_id=excluded.primary_player_id,merged_at=excluded.merged_at,undo_until=excluded.undo_until,updated_at=excluded.updated_at,device_id=excluded.device_id,version=version+1,deleted_at=null',
          id,
          primary,
          now,
          now + 7 * 86400000,
          now,
          now,
          this.device,
        );
      rebuild(this.db);
    });
  }
  undoMerge(id: string) {
    this.db.transaction(() => {
      const now = this.now();
      if (
        !this.db.all(
          'select 1 from player_aliases where alias_player_id=? and deleted_at is null and undo_until>=?',
          id,
          now,
        ).length
      )
        throw Error('The seven-day undo period has ended.');
      this.db.run(
        'update player_aliases set deleted_at=?,updated_at=?,device_id=?,version=version+1 where alias_player_id=?',
        now,
        now,
        this.device,
        id,
      );
      rebuild(this.db);
    });
  }
}
