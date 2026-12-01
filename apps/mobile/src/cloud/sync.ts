import { getTableColumns } from 'drizzle-orm';
import {
  eventSchema,
  cloudTables,
  rowKey,
  pullSchema,
  pushResult,
  type CloudRow,
  type CloudTable,
  type MatchEvent,
} from 'shared';
import { tables, restore, type Backup } from '../backup/archive';
import type { SquadRepository } from '../db/squad';
import { setting, setSetting, type Row, type Connection } from '../db/storage';

export type RequestCloud = (path: string, body?: unknown, method?: string) => Promise<unknown>;
type Table = keyof typeof tables;
const names = [...cloudTables, 'match_events'] as Table[];
type Change = { id: number; kind: Table; data: string };
const eventFrom = (r: Row) =>
  eventSchema.parse({
    id: r.id,
    deviceId: r.device_id,
    seq: r.seq,
    type: r.type,
    payload: JSON.parse(String(r.payload_json)),
    createdAt: r.created_at,
    matchId: r.match_id,
  });
const eventRow = (e: MatchEvent): Row => ({
  id: e.id,
  device_id: e.deviceId,
  seq: e.seq,
  type: e.type,
  payload_json: JSON.stringify(e.payload),
  created_at: e.createdAt,
  match_id: e.matchId,
});
function empty(repo: SquadRepository): Backup {
  return {
    schemaVersion: 2,
    deviceId: repo.device,
    exportedAt: repo.now(),
    appVersion: '0.1.0',
    tables: Object.fromEntries(names.map((t) => [t, []])),
  };
}
export function link(repo: SquadRepository, owner: string, upload: boolean) {
  const db = repo.db;
  db.transaction(() => {
    if (setting(db, 'cloudOwner')) throw Error('Disconnect the current account first.');
    db.exec(
      'create table if not exists sync_outbox(id integer primary key autoincrement,kind text not null,data text not null)',
    );
    db.run('delete from sync_outbox');
    for (const t of names) {
      const cols = Object.keys(getTableColumns(tables[t]));
      const obj = (prefix: string) =>
        'json_object(' + cols.map((k) => "'" + k + "'," + prefix + k).join(',') + ')';
      for (const action of ['insert', 'update']) {
        db.exec(
          'create trigger if not exists sync_' +
            action +
            '_' +
            t +
            ' after ' +
            action +
            ' on ' +
            t +
            " when exists(select 1 from settings where key='cloudOwner') and not exists(select 1 from settings where key='cloudApplying') begin insert into sync_outbox(kind,data) values('" +
            t +
            "'," +
            obj('new.') +
            '); end',
        );
      }
      if (upload)
        db.run(
          'insert into sync_outbox(kind,data) select ?, ' +
            obj('') +
            ' from ' +
            t +
            (t === 'match_events' ? ' order by match_id,seq' : ''),
          t,
        );
    }
    setSetting(db, 'cloudOwner', owner);
    setSetting(db, 'cloudGeneration', repo.newId());
    setSetting(db, 'cloudCursor', '0');
    if (!upload) setSetting(db, 'cloudReplace', '1');
  });
}
function clearLink(db: Connection) {
  db.run(
    "delete from settings where key in ('cloudOwner','cloudGeneration','cloudReplace','cloudCursor','cloudStatus','cloudApplying','cloudLast') or key like 'scorer/%'",
  );
  db.run('delete from sync_outbox');
}
export function disconnect(repo: SquadRepository, remove = false) {
  if (remove)
    restore(repo.db, empty(repo), 'Replace', 'REPLACE', {
      before: () => clearLink(repo.db),
      after: () => {},
    });
  else repo.db.transaction(() => clearLink(repo.db));
}
export function eraseGuest(repo: SquadRepository, confirmation: string) {
  if (setting(repo.db, 'cloudOwner') || confirmation !== 'ERASE')
    throw Error('Type ERASE in guest mode to erase this phone.');
  restore(repo.db, empty(repo), 'Replace', 'REPLACE');
}
export async function sync(repo: SquadRepository, request: RequestCloud) {
  const db = repo.db,
    generation = setting(db, 'cloudGeneration');
  if (!generation) return;
  const valid = () => {
    if (setting(db, 'cloudGeneration') !== generation) throw Error('Account changed.');
  };
  const replace = !!setting(db, 'cloudReplace');
  const claimed = new Set<string>();
  while (!replace) {
    const batch = db.all<Change>('select * from sync_outbox order by id limit 200');
    if (!batch.length) break;
    const rows: CloudRow[] = [],
      events: MatchEvent[] = [],
      changes = new Map<number, { key: string; match?: string }>();
    let bytes = 0;
    for (const ch of batch) {
      bytes += new TextEncoder().encode(ch.data).length + 128;
      if (changes.size && bytes > 8 * 1024 * 1024) break;
      const row: Row = JSON.parse(ch.data);
      if (ch.kind === 'match_events') {
        const e = eventFrom(row);
        events.push(e);
        changes.set(ch.id, { key: e.id, match: e.matchId });
      } else {
        const entry = { table: ch.kind as CloudTable, row };
        rows.push(entry);
        changes.set(ch.id, {
          key: ch.kind + '/' + rowKey(entry),
          ...(ch.kind === 'matches' ? { match: String(row.id) } : {}),
        });
      }
    }
    for (const { match } of changes.values())
      if (match && !claimed.has(match)) {
        await request('/matches/' + match + '/scorer/claim', {
          deviceId: repo.device,
          takeover: false,
        });
        valid();
        claimed.add(match);
      }
    const result = pushResult.parse(
      await request('/sync/push', { deviceId: repo.device, rows, events }),
    );
    valid();
    db.transaction(() => {
      if (result.refresh) setSetting(db, 'cloudCursor', '0');
      for (const [id, { key, match }] of changes) {
        const rejection = result.rejected.find((r) => r.id === key);
        if (rejection && match) setSetting(db, 'scorer/' + match, 'fork');
        else if (rejection || !result.accepted.includes(key))
          throw Error('Cloud could not accept a change. Local data is safe.');
        db.run('delete from sync_outbox where id=?', id);
      }
    });
  }
  let cursor = setting(db, 'cloudCursor') ?? '0';
  const data = empty(repo),
    entries = new Map<string, CloudRow>(),
    events = new Map<string, MatchEvent>();
  for (;;) {
    const page = pullSchema.parse(await request('/sync/pull?cursor=' + cursor));
    valid();
    for (const row of page.rows) entries.set(row.table + '/' + rowKey(row), row);
    for (const e of page.events) events.set(e.id, e);
    if (page.hasMore && page.nextCursor === cursor) throw Error('Cloud cursor did not advance.');
    cursor = page.nextCursor;
    if (!page.hasMore) break;
  }
  const frozen = (id: unknown) => setting(db, 'scorer/' + String(id)) === 'fork';
  const remote: string[] = [];
  for (const { table, row } of entries.values()) {
    if (
      (table === 'matches' && frozen(row.id)) ||
      (table === 'match_squads' && frozen(row.match_id))
    )
      continue;
    if (table === 'matches' && row.device_id !== repo.device && !setting(db, 'scorer/' + row.id))
      remote.push(String(row.id));
    data.tables[table]!.push(row);
  }
  for (const e of events.values())
    if (!frozen(e.matchId)) {
      const existing = db.all<Row>('select * from match_events where id=?', e.id)[0];
      // PostgreSQL JSONB can reorder nested keys. Keep the canonical local serialization on retry.
      const row = eventRow(e);
      if (existing && JSON.stringify(eventFrom(existing)) === JSON.stringify(e))
        row.payload_json = existing.payload_json!;
      data.tables.match_events!.push(row);
    }
  const finish = () => {
    setSetting(db, 'cloudCursor', cursor);
    setSetting(db, 'cloudLast', String(repo.now()));
    db.run("delete from settings where key in ('cloudReplace','cloudApplying','cloudStatus')");
    for (const id of remote) setSetting(db, 'scorer/' + id, 'watch');
  };
  if (replace || entries.size || events.size) {
    if (replace && db.all('select id from sync_outbox limit 1').length)
      throw Error(
        'The scorebook changed during restore. Disconnect and choose Merge to keep those changes.',
      );
    restore(db, data, replace ? 'Replace' : 'Merge', 'REPLACE', {
      before: () => setSetting(db, 'cloudApplying', '1'),
      after: finish,
    });
  } else db.transaction(finish);
}
