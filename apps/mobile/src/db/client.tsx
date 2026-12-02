import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { openDatabaseSync, addDatabaseChangeListener } from 'expo-sqlite';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import * as SecureStore from 'expo-secure-store';
import { getRandomBytes } from 'expo-crypto';
import { v7 } from 'uuid';
import { migrate, setting, setSetting, type Connection } from './storage';
import { rebuild } from './cache';
import * as schema from './schema';
import { SquadRepository } from './squad';
import { autoBackup } from '../backup/files';
import { backgroundSync, syncNow } from '../cloud/client';
import { restoreReports } from '../diagnostics';
import { Page, Label, Chip, Skeleton } from '../components/Controls';
const newId = () => v7({ random: getRandomBytes(16) });
function open() {
  const sql = openDatabaseSync('pitchpro.db', { enableChangeListener: true });
  const db: Connection = {
    exec: (q) => sql.execSync(q),
    all: (q, ...v) => sql.getAllSync(q, ...v),
    firstAsync: (q, ...v) => sql.getFirstAsync(q, ...v),
    run: (q, ...v) => {
      sql.runSync(q, ...v);
    },
    transaction<T>(fn: () => T) {
      let result: T;
      sql.withTransactionSync(() => {
        result = fn();
      });
      return result!;
    },
  };
  try {
    migrate(db);
    if (setting(db, 'careerCacheVersion') !== '1')
      db.transaction(() => {
        rebuild(db);
        setSetting(db, 'careerCacheVersion', '1');
      });
    let device = SecureStore.getItem('pitchpro.device');
    if (!device) {
      device = newId();
      SecureStore.setItem('pitchpro.device', device);
    }
    return { repo: new SquadRepository(db, device, newId), orm: drizzle(sql, { schema }), sql };
  } catch (e) {
    sql.closeSync();
    throw e;
  }
}
const Context = createContext<ReturnType<typeof open> | null>(null);
export function DatabaseProvider({ children }: PropsWithChildren) {
  const [store, setStore] = useState<ReturnType<typeof open> | null>(null),
    [error, setError] = useState(''),
    [attempt, retry] = useState(0);
  useEffect(() => {
    let local: ReturnType<typeof open>;
    try {
      local = open();
      setStore(local);
    } catch (e) {
      setError(String(e));
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    let completedMatchChanged = false;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (completedMatchChanged) {
          completedMatchChanged = false;
          void syncNow(local.repo).catch(() => {});
        }
        void autoBackup(local.repo).catch((e) =>
          local.repo.db.run(
            'insert or replace into settings(key,value) values(?,?)',
            'backupError',
            String(e),
          ),
        );
      }, 350);
    };
    schedule();
    void restoreReports(local.repo.db).catch(() => {});
    const stopSync = backgroundSync(local.repo);
    const changes = addDatabaseChangeListener((e) => {
      if (e.tableName === 'team_match_results') completedMatchChanged = true;
      if (
        [
          'players',
          'teams',
          'matches',
          'team_match_results',
          'tournaments',
          'tournament_teams',
          'fixtures',
          'venues',
          'team_players',
          'player_aliases',
        ].includes(e.tableName)
      )
        schedule();
    });
    const app = AppState.addEventListener('change', (s) => {
      if (s === 'active') schedule();
    });
    return () => {
      stopSync();
      app.remove();
      changes.remove();
      clearTimeout(timer);
      local.sql.closeSync();
    };
  }, [attempt]);
  if (error)
    return (
      <Page>
        <Label>Could not open local data. {error}</Label>
        <Chip
          label="Retry"
          onPress={() => {
            setError('');
            retry((a) => a + 1);
          }}
        />
      </Page>
    );
  if (!store)
    return (
      <Page>
        <Skeleton />
      </Page>
    );
  return <Context.Provider value={store}>{children}</Context.Provider>;
}
export function useLocal() {
  const store = useContext(Context);
  if (!store) throw Error('Local database unavailable');
  return store;
}
