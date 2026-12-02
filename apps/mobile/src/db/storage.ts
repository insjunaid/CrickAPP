export type Value = string | number | null;
export type Row = Record<string, Value>;
export interface Connection {
  exec(sql: string): void;
  all<T>(sql: string, ...params: Value[]): T[];
  firstAsync?<T>(sql: string, ...params: Value[]): Promise<T | null>;
  run(sql: string, ...params: Value[]): void;
  transaction<T>(work: () => T): T;
}
import migrations from './migrations/bundled.json';
export function migrate(db: Connection) {
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON');
  db.transaction(() => {
    const version = db.all<{ user_version: number }>('PRAGMA user_version')[0]!.user_version;
    if (version > migrations.length) throw Error('Update PitchPro to open this database.');
    for (let i = version; i < migrations.length; i++) {
      db.exec(migrations[i]!);
      db.exec('PRAGMA user_version=' + String(i + 1));
    }
  });
}
export function setting(db: Connection, key: string) {
  return db.all<{ value: string }>('select value from settings where key=?', key)[0]?.value;
}
export function setSetting(db: Connection, key: string, value: string) {
  db.run(
    'insert into settings(key,value) values(?,?) on conflict(key) do update set value=excluded.value',
    key,
    value,
  );
}
