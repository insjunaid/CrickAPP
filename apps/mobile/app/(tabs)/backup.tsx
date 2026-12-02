import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { settings } from '../../src/db/schema';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Picker from 'expo-document-picker';
import { Page, Label, Chip, Field, Row, Segmented, Toast } from '../../src/components/Controls';
import { useLocal } from '../../src/db/client';
import { setting } from '../../src/db/storage';
import { readBackup, shareBackup, copies, removeLocalCopies } from '../../src/backup/files';
import { eraseGuest } from '../../src/cloud/sync';
import { chooseReports, reportsAvailable } from '../../src/diagnostics';
import { restore, type Backup } from '../../src/backup/archive';
export default function BackupScreen() {
  const { repo, orm } = useLocal(),
    router = useRouter(),
    { file } = useLocalSearchParams<{ file?: string }>();
  const [preview, setPreview] = useState<Backup | null>(null),
    [erase, setErase] = useState(false),
    [eraseText, setEraseText] = useState(''),
    [mode, setMode] = useState<'Merge' | 'Replace'>('Merge'),
    [confirm, setConfirm] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  async function work(fn: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    try {
      await fn();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function inspect(uri: string) {
    setPreview(null);
    setConfirm('');
    setMode('Merge');
    setPreview(await readBackup(uri));
  }
  useEffect(() => {
    if (file) {
      void work(() => inspect(file));
      router.setParams({ file: '' });
    }
  }, [file, router]);
  useLiveQuery(orm.select().from(settings));
  const latest = setting(repo.db, 'lastExport');
  const copyError = setting(repo.db, 'backupError');
  return (
    <Page>
      <Label title>Backup</Label>
      <Chip
        label={
          'Anonymous crash reports · ' + (setting(repo.db, 'crashReports') === 'on' ? 'On' : 'Off')
        }
        selected={setting(repo.db, 'crashReports') === 'on'}
        disabled={!reportsAvailable || busy}
        onPress={() =>
          void work(() => chooseReports(repo.db, setting(repo.db, 'crashReports') !== 'on'))
        }
      />
      <Chip label="Cloud backup and account" onPress={() => router.push('/account')} />
      <Label muted>
        {latest
          ? 'Last file export · ' + new Date(Number(latest)).toLocaleString()
          : 'No file exported yet'}
      </Label>
      <Row>
        <Chip
          label="Export backup"
          disabled={busy}
          onPress={() =>
            void work(async () => {
              await shareBackup(repo);
              setMessage('Share sheet closed.');
            })
          }
        />
        <Chip
          label="Import backup"
          disabled={busy}
          onPress={() =>
            void work(async () => {
              const picked = await Picker.getDocumentAsync({ copyToCacheDirectory: true });
              if (!picked.canceled) await inspect(picked.assets[0]!.uri);
            })
          }
        />
      </Row>
      {preview && (
        <>
          <Label title>Restore preview</Label>
          <Label>
            {preview.tables.players!.length} players · {preview.tables.teams!.length} teams ·{' '}
            {preview.tables.matches!.length} matches · {preview.tables.tournaments!.length}{' '}
            tournaments
          </Label>
          <Segmented options={['Merge', 'Replace'] as const} value={mode} onChange={setMode} />
          {mode === 'Replace' && (
            <Field
              label="Type REPLACE to replace all local records"
              value={confirm}
              onChange={setConfirm}
            />
          )}
          <Row>
            <Chip
              label="Restore backup"
              disabled={busy || (mode === 'Replace' && confirm !== 'REPLACE')}
              onPress={() =>
                void work(async () => {
                  setMessage('Restoring records and rebuilding stats…');
                  await new Promise((resolve) => setTimeout(resolve, 30));
                  restore(repo.db, preview, mode, confirm);
                  setPreview(null);
                  setMessage('Backup restored.');
                })
              }
            />
            <Chip label="Cancel restore" onPress={() => setPreview(null)} />
          </Row>
        </>
      )}
      <Label title>On-device copies</Label>
      <Label muted>
        These copies are removed when you uninstall PitchPro. Export a file to keep it elsewhere.
      </Label>
      {copies().length === 0 && <Label muted>No local copies yet.</Label>}
      {copies().map((f) => (
        <Chip
          key={f.uri}
          label={f.name.replace('.pitchpro', '')}
          disabled={busy}
          onPress={() => void work(() => inspect(f.uri))}
        />
      ))}
      {copyError && <Toast message={'Automatic backup: ' + copyError} />}
      {!setting(repo.db, 'cloudOwner') && (
        <>
          {erase ? (
            <>
              <Label>Export a backup before erasing your scorebook and on-device copies.</Label>
              <Chip
                label="Export first"
                disabled={busy}
                onPress={() => void work(() => shareBackup(repo))}
              />
              <Field label="Type ERASE to confirm" value={eraseText} onChange={setEraseText} />
              <Chip
                label="Confirm erase"
                disabled={busy || eraseText !== 'ERASE'}
                onPress={() =>
                  void work(async () => {
                    eraseGuest(repo, eraseText);
                    await removeLocalCopies();
                    setErase(false);
                    setEraseText('');
                    setMessage('Local scorebook erased.');
                  })
                }
              />
              <Chip
                label="Cancel"
                onPress={() => {
                  setErase(false);
                  setEraseText('');
                }}
              />
            </>
          ) : (
            <Chip label="Erase this phone" onPress={() => setErase(true)} />
          )}
        </>
      )}
      {busy && (
        <ActivityIndicator accessibilityRole="progressbar" accessibilityLabel="Processing backup" />
      )}
      {message && <Toast message={message} />}
    </Page>
  );
}
