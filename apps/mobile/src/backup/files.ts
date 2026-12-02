import { Directory, File, Paths } from 'expo-file-system';
import { digestStringAsync, CryptoDigestAlgorithm } from 'expo-crypto';
import * as Sharing from 'expo-sharing';
import Constants from 'expo-constants';
import { decode, encodeJson, snapshotJson } from './archive';
import type { SquadRepository } from '../db/squad';
import { setting, setSetting } from '../db/storage';
const digest = (s: string) => digestStringAsync(CryptoDigestAlgorithm.SHA256, s);
const day = 86400000;
const folder = () => new Directory(Paths.document, 'backups');
export function copies() {
  const dir = folder();
  return dir.exists
    ? dir
        .list()
        .filter((f): f is File => f instanceof File && f.name.endsWith('.pitchpro'))
        .sort((a, b) => b.name.localeCompare(a.name))
    : [];
}
export const readBackup = async (uri: string) =>
  decode(await new File(uri).bytes(), digest, Constants.expoConfig?.version ?? '0.1.0');
async function write(repo: SquadRepository, dir: Directory, name: string) {
  const now = Date.now(),
    bytes = await encodeJson(
      await snapshotJson(repo.db, repo.device, Constants.expoConfig?.version ?? '0.1.0', now),
      digest,
    );

  const temp = new File(dir, repo.newId() + '.partial'),
    final = new File(dir, name);
  try {
    dir.create({ intermediates: true, idempotent: true });
    temp.create();
    temp.write(bytes);
    temp.move(final);
    return final;
  } catch {
    if (temp.exists) temp.delete();
    throw Error('Could not save the backup. Check available storage and try again.');
  }
}
export async function shareBackup(repo: SquadRepository) {
  if (!(await Sharing.isAvailableAsync())) throw Error('Sharing is unavailable on this device.');
  const exports = new Directory(Paths.cache, 'exports');
  if (exports.exists)
    for (const old of exports.list()) {
      const stamp = Number(old.name.split('_')[0]);
      if (old instanceof Directory && stamp > 0 && Date.now() - stamp > day) old.delete();
    }
  const dir = new Directory(exports, Date.now() + '_' + repo.newId());
  try {
    const file = await write(
      repo,
      dir,
      'pitchpro-backup-' + new Date().toISOString().slice(0, 10) + '.pitchpro',
    );
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/vnd.pitchpro.backup',
      UTI: 'app.pitchpro.backup',
    });
    setSetting(repo.db, 'lastExport', String(Date.now()));
  } catch (error) {
    if (dir.exists) dir.delete();
    throw error;
  }
}
let pending: Promise<void> | undefined;
export async function removeLocalCopies() {
  // A backup may already be compressing the scorebook when a user signs out.
  await pending?.catch(() => {});
  for (const dir of [folder(), new Directory(Paths.cache, 'exports')]) {
    if (dir.exists) dir.delete();
  }
}
export const safetyCopy = (repo: SquadRepository) =>
  write(repo, folder(), new Date().toISOString().replaceAll(':', '-') + '.pitchpro');
export function autoBackup(repo: SquadRepository) {
  if (pending) return pending;
  pending = (async () => {
    const last = Number(setting(repo.db, 'lastAuto') ?? 0);
    if (Date.now() - last < day) return;
    if (
      !repo.db.all(
        'select id from players union all select id from teams union all select id from matches limit 1',
      ).length
    )
      return;
    await write(repo, folder(), new Date().toISOString().replaceAll(':', '-') + '.pitchpro');
    for (const old of copies().slice(5)) old.delete();
    setSetting(repo.db, 'lastAuto', String(Date.now()));
    repo.db.run("delete from settings where key='backupError'");
  })().finally(() => {
    pending = undefined;
  });
  return pending;
}
export function showReminder(repo: SquadRepository) {
  if (setting(repo.db, 'cloudOwner') && setting(repo.db, 'cloudLast')) return false;
  const last = Math.max(
    Number(setting(repo.db, 'lastExport') ?? 0),
    Number(setting(repo.db, 'lastReminder') ?? 0),
  );
  return (
    !setting(repo.db, 'hideReminder') &&
    Date.now() - last >= 30 * day &&
    repo.db.all<{ n: number }>('select count(distinct match_id) n from team_match_results')[0]!.n >=
      3
  );
}
