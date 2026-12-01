import { useState } from 'react';
import { useRouter } from 'expo-router';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useLocal } from '../db/client';
import { team_match_results } from '../db/schema';
import { setSetting } from '../db/storage';
import { showReminder } from '../backup/files';
import { Chip, Row, ChartCard } from './Controls';
export function BackupReminder() {
  const { repo, orm } = useLocal(),
    router = useRouter(),
    [hidden, hide] = useState(false);
  useLiveQuery(orm.select({ id: team_match_results.match_id }).from(team_match_results));
  if (hidden || !showReminder(repo)) return null;
  function dismiss(forever: boolean) {
    setSetting(repo.db, forever ? 'hideReminder' : 'lastReminder', String(Date.now()));
    hide(true);
  }
  return (
    <ChartCard title="Keep your stats safe">
      <Row>
        <Chip label="Export a backup" selected onPress={() => router.push('/backup')} />
        <Chip label="Sign in" onPress={() => router.push('/account')} />
        <Chip label="Remind me later" onPress={() => dismiss(false)} />
        <Chip label="Don't show again" onPress={() => dismiss(true)} />
      </Row>
    </ChartCard>
  );
}
