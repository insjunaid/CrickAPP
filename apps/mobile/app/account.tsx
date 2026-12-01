import { useState } from 'react';
import { Alert, Share } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { z } from 'zod';
import { Page, Label, Field, Chip } from '../src/components/Controls';
import { useLocal } from '../src/db/client';
import { settings } from '../src/db/schema';
import { setting, setSetting } from '../src/db/storage';
import { safetyCopy, removeLocalCopies } from '../src/backup/files';
import {
  auth,
  origin,
  remember,
  forget,
  accountRequest,
  syncNow,
  transport,
} from '../src/cloud/client';
import { disconnect, link } from '../src/cloud/sync';
export default function Account() {
  const { repo, orm } = useLocal(),
    { match } = useLocalSearchParams<{ match?: string }>();
  useLiveQuery(orm.select().from(settings));
  const [phone, setPhone] = useState(''),
    [otp, setOtp] = useState(''),
    [sent, setSent] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [session, setSession] = useState<{ owner: string; token: string } | null>(null);
  const owner = setting(repo.db, 'cloudOwner'),
    last = setting(repo.db, 'cloudLast');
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
  async function signed() {
    const result = await auth().getSession();
    if (!result.data) throw Error('Sign-in did not finish. Try again.');
    setSession({ owner: result.data.user.id, token: result.data.session.token });
  }
  async function connect(upload: boolean) {
    if (!session) return;
    const me = z.object({ deletionDue: z.unknown() }).parse(await transport(session.token)('/me'));
    if (me.deletionDue) {
      setMessage('Account deletion is scheduled. Cancel it to reconnect.');
      return;
    }
    if (!upload) {
      const count = () => repo.db.all<{ n: number }>('select total_changes() n')[0]!.n;
      const before = count();
      await safetyCopy(repo);
      if (count() !== before)
        throw Error('Local data changed while saving the backup. Retry or merge both scorebooks.');
    }
    remember(session.owner, session.token);
    link(repo, session.owner, upload);
    setSession(null);
    await syncNow(repo);
  }
  async function leave(remove: boolean) {
    disconnect(repo, remove);
    setSession(null);
    try {
      if (remove) await removeLocalCopies();
    } finally {
      await forget();
    }
    setMessage('Signed out.');
  }
  const button = (label: string, fn: () => Promise<void>) => (
    <Chip label={label} disabled={busy} onPress={() => void work(fn)} />
  );
  return (
    <Page>
      <Label title>Cloud backup</Label>
      {message && <Label>{message}</Label>}
      {owner ? (
        <>
          <Label>
            {setting(repo.db, 'cloudStatus') ??
              (last
                ? 'Last synced ' + new Date(Number(last)).toLocaleString()
                : 'Waiting for first sync')}
          </Label>
          {button('Sync now', () => syncNow(repo))}
          {match && (
            <>
              {button('Share live link', async () => {
                await syncNow(repo);
                const { shareCode } = z
                  .object({ shareCode: z.string() })
                  .parse(await accountRequest(repo)('/matches/' + match + '/share', {}));
                await Share.share({ message: origin + '/live/' + shareCode });
              })}
              {button('Take over scoring', async () => {
                await syncNow(repo);
                if (setting(repo.db, 'scorer/' + match) === 'fork')
                  throw Error('Export this fork before restoring the cloud scorebook.');
                const lease = z.object({ ok: z.boolean() }).parse(
                  await accountRequest(repo)('/matches/' + match + '/scorer/claim', {
                    deviceId: repo.device,
                    takeover: true,
                  }),
                );
                if (!lease.ok)
                  throw Error('The current scorer must release scoring, or the lease must expire.');
                setSetting(repo.db, 'scorer/' + match, 'writer');
                setMessage('This phone can score.');
              })}
              {button('Release scoring', async () => {
                await syncNow(repo);
                await accountRequest(repo)('/matches/' + match + '/scorer/release', {
                  deviceId: repo.device,
                });
                setSetting(repo.db, 'scorer/' + match, 'watch');
                setMessage('Another phone can now take over.');
              })}
            </>
          )}
          <Chip
            label="Sign out"
            disabled={busy}
            onPress={() =>
              Alert.alert('Sign out', 'Choose what to keep on this phone.', [
                { text: 'Cancel' },
                { text: 'Keep data', onPress: () => void work(() => leave(false)) },
                {
                  text: 'Remove data',
                  style: 'destructive',
                  onPress: () => void work(() => leave(true)),
                },
              ])
            }
          />
          <Chip
            label="Delete account"
            disabled={busy}
            onPress={() =>
              Alert.alert(
                'Delete cloud account?',
                'Cloud data will be deleted in seven days. Your scorebook stays on this phone.',
                [
                  { text: 'Cancel' },
                  {
                    text: 'Schedule deletion',
                    style: 'destructive',
                    onPress: () =>
                      void work(async () => {
                        await accountRequest(repo)('/me', undefined, 'DELETE');
                        await leave(false);
                        setMessage('Deletion scheduled. Sign in within seven days to cancel.');
                      }),
                  },
                ],
              )
            }
          />
        </>
      ) : session ? (
        <>
          <Label>
            Upload your {repo.db.all<{ n: number }>('select count(*) n from matches')[0]!.n} local
            matches and merge with your cloud scorebook?
          </Label>
          {button('Merge both', () => connect(true))}
          <Chip
            label="Use cloud only"
            disabled={busy}
            onPress={() =>
              Alert.alert('Replace local scorebook?', 'A local backup will be saved first.', [
                { text: 'Cancel' },
                { text: 'Use cloud only', onPress: () => void work(() => connect(false)) },
              ])
            }
          />
          {button('Cancel scheduled account deletion', async () => {
            await transport(session.token)('/me/cancel-deletion', {});
            setMessage('Account is available.');
          })}
        </>
      ) : (
        <>
          <Label>
            {match
              ? 'Live links need a free account.'
              : 'Sign in to back up and sync your scorebook across phones.'}
          </Label>
          {button('Continue with Google', async () => {
            const response = await auth().signIn.social({
              provider: 'google',
              callbackURL: '/account',
            });
            if (response.error) throw Error(response.error.message);
            await signed();
          })}
          <Field label="Phone with country code" value={phone} onChange={setPhone} />
          {button('Send verification code', async () => {
            const r = await auth().phoneNumber.sendOtp({ phoneNumber: phone });
            if (r.error) throw Error(r.error.message);
            setSent(true);
          })}
          {sent && (
            <>
              <Field label="Verification code" value={otp} onChange={setOtp} />
              {button('Verify', async () => {
                const r = await auth().phoneNumber.verify({ phoneNumber: phone, code: otp });
                if (r.error) throw Error(r.error.message);
                await signed();
              })}
            </>
          )}
        </>
      )}
      <Chip
        label={owner ? 'Back' : 'Not now'}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      />
    </Page>
  );
}
