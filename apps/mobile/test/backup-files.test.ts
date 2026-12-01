/// <reference types="node" />
import { afterEach, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { v7 } from 'uuid';
import type { Connection } from '../src/db/storage';
import { SquadRepository } from '../src/db/squad';
import {
  autoBackup,
  copies,
  shareBackup,
  showReminder,
  removeLocalCopies,
} from '../src/backup/files';

const disk = vi.hoisted(() => ({
  files: new Map<string, Uint8Array>(),
  dirs: new Set<string>(),
  full: false,
  shared: '',
}));
vi.mock('expo-file-system', () => {
  class Entry {
    uri: string;
    name: string;
    constructor(base: string | Entry, ...parts: string[]) {
      this.uri = [typeof base === 'string' ? base : base.uri, ...parts].join('/');
      this.name = this.uri.split('/').at(-1)!;
    }
  }
  class File extends Entry {
    get exists() {
      return disk.files.has(this.uri);
    }
    create() {
      disk.files.set(this.uri, new Uint8Array());
    }
    write(bytes: Uint8Array) {
      if (disk.full) throw Error('ENOSPC');
      disk.files.set(this.uri, bytes);
    }
    move(other: File) {
      disk.files.set(other.uri, disk.files.get(this.uri)!);
      this.delete();
      this.uri = other.uri;
    }
    delete() {
      disk.files.delete(this.uri);
    }
  }
  class Directory extends Entry {
    get exists() {
      return disk.dirs.has(this.uri);
    }
    create() {
      disk.dirs.add(this.uri);
    }
    list() {
      return [...disk.files.keys()]
        .filter((k) => k.slice(0, k.lastIndexOf('/')) === this.uri)
        .map((k) => new File(k));
    }
    delete() {
      for (const f of this.list()) f.delete();
      disk.dirs.delete(this.uri);
    }
  }
  return { File, Directory, Paths: { cache: 'cache', document: 'docs' } };
});
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '0.1.0' } } }));
vi.mock('expo-sharing', () => ({
  isAvailableAsync: async () => true,
  shareAsync: async (uri: string) => {
    disk.shared = uri;
  },
}));
vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'sha256' },
  digestStringAsync: async (_: string, s: string) => createHash('sha256').update(s).digest('hex'),
}));
function fixture() {
  const settings = new Map<string, string>();
  const db: Connection = {
    exec: () => {},
    transaction: (f) => f(),
    all: <T>(sql: string, key?: string | number | null) => {
      if (sql.includes('from settings'))
        return (settings.has(String(key)) ? [{ value: settings.get(String(key)) }] : []) as T[];
      if (sql.startsWith('select id from players union')) return [{ id: 'a' }] as T[];
      if (sql.startsWith('select count')) return [{ n: 3 }] as T[];
      return [];
    },
    run: (sql, key, value) => {
      if (sql.startsWith('insert into settings')) settings.set(String(key), String(value));
    },
  };
  return { repo: new SquadRepository(db, v7(), () => v7()), settings };
}
afterEach(() => {
  vi.useRealTimers();
  disk.files.clear();
  disk.dirs.clear();
  disk.full = false;
  disk.shared = '';
});
it('EC-089 low storage cleans staging files and allows a later export', async () => {
  const { repo } = fixture();
  disk.full = true;
  await expect(shareBackup(repo)).rejects.toThrow('storage');
  expect(disk.files.size).toBe(0);
  disk.full = false;
  await shareBackup(repo);
  expect(disk.files.get(disk.shared)?.byteLength).toBeGreaterThan(32);
});
it('concurrent daily backups coalesce, retain five copies and preserve copies on failure', async () => {
  const { repo } = fixture();
  vi.useFakeTimers();
  const start = Date.UTC(2026, 0, 1);
  for (let i = 0; i < 6; i++) {
    vi.setSystemTime(start + i * 86400000);
    await Promise.all([autoBackup(repo), autoBackup(repo)]);
    await autoBackup(repo);
  }
  const retained = copies().map((f) => f.name);
  expect(retained).toHaveLength(5);
  expect(retained.at(-1)).toContain('2026-01-02');
  vi.setSystemTime(start + 6 * 86400000);
  disk.full = true;
  await expect(autoBackup(repo)).rejects.toThrow('storage');
  expect(copies().map((f) => f.name)).toEqual(retained);
});
it('backup reminder respects export, snooze, and permanent dismissal', () => {
  const { repo, settings } = fixture();
  expect(showReminder(repo)).toBe(true);
  settings.set('lastReminder', String(Date.now()));
  expect(showReminder(repo)).toBe(false);
  settings.clear();
  settings.set('lastExport', String(Date.now()));
  expect(showReminder(repo)).toBe(false);
  settings.clear();
  settings.set('hideReminder', '1');
  expect(showReminder(repo)).toBe(false);
});
it('removing phone data waits for an in-flight automatic backup and clears on-device copies', async () => {
  const { repo } = fixture();
  await Promise.all([autoBackup(repo), removeLocalCopies()]);
  expect(copies()).toHaveLength(0);
  expect(disk.files.size).toBe(0);
});
