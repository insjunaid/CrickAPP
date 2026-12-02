import { Zip, ZipDeflate, ZipPassThrough, unzipSync, strToU8, strFromU8 } from 'fflate';
import { z } from 'zod';
import { createSelectSchema } from 'drizzle-zod';
import { getTableColumns } from 'drizzle-orm';
import * as s from '../db/schema';
import { playerInput, teamInput } from '../db/squad';
import { rebuild } from '../db/cache';
import type { Connection, Row } from '../db/storage';
export const tables = {
  players: s.players,
  venues: s.venues,
  teams: s.teams,
  team_players: s.team_players,
  player_aliases: s.player_aliases,
  tournaments: s.tournaments,
  tournament_teams: s.tournament_teams,
  fixtures: s.fixtures,
  matches: s.matches,
  match_squads: s.match_squads,
  match_events: s.match_events,
};
type Table = keyof typeof tables;
const names = Object.keys(tables) as Table[];
const keys: Record<Table, string[]> = {
  players: ['id'],
  venues: ['id'],
  teams: ['id'],
  tournaments: ['id'],
  matches: ['id'],
  fixtures: ['id'],
  match_events: ['id'],
  team_players: ['team_id', 'player_id'],
  tournament_teams: ['tournament_id', 'team_id'],
  player_aliases: ['alias_player_id'],
  match_squads: ['match_id', 'team_id', 'player_id'],
};
const rowSchema = z.record(z.string(), z.union([z.string(), z.number(), z.null()]));
const schema = z.strictObject({
  schemaVersion: z.int().positive(),
  appVersion: z.string().min(1),
  exportedAt: z.int().nonnegative(),
  deviceId: z.uuidv7(),
  tables: z.record(z.string(), z.array(rowSchema)),
});
export type Backup = z.infer<typeof schema>;
export type Digest = (s: string) => Promise<string>;
export function snapshot(
  db: Connection,
  deviceId: string,
  appVersion: string,
  exportedAt: number,
): Backup {
  return db.transaction(() => ({
    schemaVersion: 2,
    appVersion,
    exportedAt,
    deviceId,
    tables: Object.fromEntries(names.map((t) => [t, db.all<Row>('select * from ' + t)])),
  }));
}
// One read statement gives every table the same SQLite snapshot, including in WAL mode.
const tableQueries = names.map((t) => {
  const columns = Object.keys(getTableColumns(tables[t]));
  const fields = columns.map((c) => "'" + c + "'," + c).join(',');
  return "'" + t + "',json((select json_group_array(json_object(" + fields + ')) from ' + t + '))';
});
const snapshotQuery =
  "select json_object('schemaVersion',2,'appVersion',?,'exportedAt',?,'deviceId',?,'tables',json_object(" +
  tableQueries.join(',') +
  ')) as data';
export async function snapshotJson(
  db: Connection,
  deviceId: string,
  appVersion: string,
  exportedAt: number,
) {
  if (!db.firstAsync) return JSON.stringify(snapshot(db, deviceId, appVersion, exportedAt));
  const row = await db.firstAsync<{ data: string }>(
    snapshotQuery,
    appVersion,
    exportedAt,
    deviceId,
  );
  if (!row) throw Error('Could not read the local scorebook.');
  return row.data;
}
export function encode(backup: Backup, digest: Digest) {
  return encodeJson(JSON.stringify(backup), digest);
}
export async function encodeJson(data: string, digest: Digest) {
  const checksum = strToU8(await digest(data));
  const chunks: Uint8Array[] = [];
  const archive = new Zip((error, chunk) => {
    if (error) throw error;
    chunks.push(chunk);
  });
  const ledger = new ZipDeflate('backup.json', { level: 3 });
  archive.add(ledger);
  // Compression runs on the JS thread in Hermes. Yield between blocks so large
  // offline scorebooks can be backed up while navigation and scoring continue.
  const block = 8 * 1024;
  for (let start = 0; start < data.length;) {
    let end = Math.min(start + block, data.length);
    const last = data.charCodeAt(end - 1);
    if (end < data.length && last >= 0xd800 && last <= 0xdbff) end--;
    ledger.push(strToU8(data.slice(start, end)), end === data.length);
    start = end;
    if (end < data.length)
      await new Promise<void>((resolve) => {
        if (typeof requestIdleCallback === 'function')
          requestIdleCallback(() => resolve(), { timeout: 250 });
        else setTimeout(resolve, 0);
      });
  }
  const hash = new ZipPassThrough('sha256.txt');
  archive.add(hash);
  hash.push(checksum, true);
  archive.end();
  const result = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}
function verifyRows(data: Backup) {
  if (Object.keys(data.tables).length !== names.length || names.some((t) => !data.tables[t]))
    throw Error('Invalid backup table list.');
  for (const t of names) {
    const validator = createSelectSchema(tables[t]).strict(),
      seen = new Set<string>();
    for (const row of data.tables[t]!) {
      validator.parse(row);
      for (const k of Object.keys(getTableColumns(tables[t])))
        if ((k === 'id' || k.endsWith('_id')) && row[k] !== null) z.uuidv7().parse(row[k]);
      if (t === 'players') playerInput.parse(row);
      if (t === 'teams') teamInput.parse(row);
      if (t !== 'match_events') {
        z.int().positive().parse(row.version);
        z.int().nonnegative().parse(row.updated_at);
      }
      const key = JSON.stringify(keys[t].map((k) => row[k]));
      if (seen.has(key)) throw Error('Duplicate backup row.');
      seen.add(key);
    }
  }
}
export async function decode(
  bytes: Uint8Array,
  digest: Digest,
  installedVersion?: string,
): Promise<Backup> {
  let json: string, checksum: string;
  try {
    const archive = unzipSync(bytes, {
      filter: (e) => ['backup.json', 'sha256.txt'].includes(e.name),
    });
    json = strFromU8(archive['backup.json']!);
    checksum = strFromU8(archive['sha256.txt']!);
  } catch {
    throw Error('Damaged backup archive.');
  }
  if ((await digest(json)) !== checksum) throw Error('Backup checksum failed.');
  const raw: unknown = JSON.parse(json);
  const { schemaVersion } = z.object({ schemaVersion: z.int() }).parse(raw);
  if (schemaVersion > 2) throw Error('Update the app to restore this backup.');
  const data = schema.parse(raw);
  if (installedVersion) {
    const parts = (v: string) => v.split('.').map((n) => Number.parseInt(n, 10));
    const source = parts(data.appVersion),
      local = parts(installedVersion);
    for (let i = 0; i < 3; i++) {
      const diff = (source[i] ?? 0) - (local[i] ?? 0);
      if (diff > 0) throw Error('Update the app to restore this backup.');
      if (diff < 0) break;
    }
  }
  if (data.schemaVersion === 1) {
    for (const row of data.tables.players ?? []) row.nickname ??= null;
    data.schemaVersion = 2;
  }
  verifyRows(data);
  return data;
}
export function restore(
  db: Connection,
  data: Backup,
  mode: 'Merge' | 'Replace',
  confirmation = '',
  hooks?: { before(): void; after(): void },
) {
  if (mode === 'Replace' && confirmation !== 'REPLACE') throw Error('Type REPLACE to confirm.');
  verifyRows(data);
  db.transaction(() => {
    hooks?.before();
    if (mode === 'Replace') {
      db.run('delete from performances');
      db.run('delete from team_match_results');
      for (const t of [...names].reverse()) db.run('delete from ' + t);
    }
    for (const t of names) {
      const pk = keys[t];
      for (const row of data.tables[t]!) {
        const columns = Object.keys(getTableColumns(tables[t])),
          values = columns.map((k) => row[k]!);
        const insert =
          'insert into ' +
          t +
          ' (' +
          columns.join(',') +
          ') values (' +
          columns.map(() => '?').join(',') +
          ')';
        if (t === 'match_events') {
          const old = db.all<Row>('select * from match_events where id=?', row.id!)[0];
          if (old) {
            if (columns.some((k) => old[k] !== row[k])) throw Error('Conflicting match event.');
            continue;
          }
          db.run(insert, ...values);
        } else
          db.run(
            insert +
              ' on conflict(' +
              pk.join(',') +
              ') do update set ' +
              columns
                .filter((k) => !pk.includes(k))
                .map((k) => k + '=excluded.' + k)
                .join(',') +
              ' where (excluded.updated_at,excluded.version,excluded.device_id) > (updated_at,version,device_id)',
            ...values,
          );
      }
    }
    rebuild(db);
    hooks?.after();
  });
}
