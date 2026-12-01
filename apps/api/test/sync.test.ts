import { beforeAll, afterAll, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { sql } from 'drizzle-orm';
import { v7 } from 'uuid';
import { ICC_STANDARD } from 'engine';
import type { MatchConfig } from 'shared';
import { Cloud } from '../src/cloud';
import { migrateCloud } from '../src/migrations';
import { cloudApp } from '../src/routes';
import { makeAuth } from '../src/auth';
import { link, disconnect, sync, eraseGuest, type RequestCloud } from '../../mobile/src/cloud/sync';
import { migrate, setting, type Connection } from '../../mobile/src/db/storage';
import { SquadRepository } from '../../mobile/src/db/squad';
import { startMatch, appendCommands, loadMatch } from '../../mobile/src/db/matches';
const native = new PGlite(),
  db = drizzle(native),
  cloud = new Cloud(db);
let otp = '',
  token = '',
  owner = '';
const origin = 'http://localhost:3000';
const app = cloudApp(
  cloud,
  makeAuth(
    db,
    { BETTER_AUTH_URL: origin, BETTER_AUTH_SECRET: 'only-for-local-tests-32-characters-long-123' },
    async (_, code) => {
      otp = code;
    },
  ),
);
async function call(path: string, body?: unknown, method?: string) {
  return app.request(origin + path, {
    method: method ?? (body ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}
const request: RequestCloud = async (path, body, method) => {
  const r = await call('/v1' + path, body, method);
  const data = await r.json();
  if (!r.ok && !(r.status === 409 && path.endsWith('/claim')))
    throw Error(path + ' ' + r.status + ' ' + JSON.stringify(data));
  return data;
};
beforeAll(async () => {
  await migrateCloud(db);
  await migrateCloud(db);
  const phoneNumber = '+15551234567';
  expect((await call('/api/auth/phone-number/send-otp', { phoneNumber })).status).toBe(200);
  const response = await call('/api/auth/phone-number/verify', { phoneNumber, code: otp });
  const data = await response.json();
  expect(response.status, JSON.stringify(data)).toBe(200);
  token = data.token;
  owner = data.user.id;
  expect(await request('/me')).toMatchObject({ id: owner });
}, 60000);
const devices: DatabaseSync[] = [];
afterAll(async () => {
  for (const device of devices) device.close();
  await native.close();
});
function phone() {
  const device = new DatabaseSync(':memory:');
  devices.push(device);
  const local: Connection = {
    exec: (q) => device.exec(q),
    run: (q, ...v) => {
      device.prepare(q).run(...v);
    },
    all: <T>(q: string, ...v: (string | number | null)[]) => device.prepare(q).all(...v) as T[],
    transaction(fn) {
      device.exec('begin');
      try {
        const value = fn();
        device.exec('commit');
        return value;
      } catch (e) {
        device.exec('rollback');
        throw e;
      }
    },
  };
  migrate(local);
  return new SquadRepository(local, v7(), v7);
}
const first = phone(),
  second = phone();
function teams(repo: SquadRepository) {
  return ['Home', 'Away'].map((name) => {
    const players = repo.quickAdd(name + ' opener,' + name + ' partner');
    const teamId = repo.saveTeam({ name, short_name: name, color: '#26734A' }, players);
    return { teamId, squad: players.map((playerId) => ({ playerId })) };
  }) as MatchConfig['teams'];
}
let id = '';
it('EC-085 and EC-071 upload 100 guest matches after an offline day and retry a committed push on a second connection', async () => {
  const sides = teams(first);
  for (let n = 0; n < 100; n++) {
    id = v7();
    const cfg: MatchConfig = {
      matchId: id,
      teams: sides,
      format: 'LIMITED_OVERS',
      oversPerInnings: 1,
      rules: ICC_STANDARD,
      commonPlayers: [],
      venueType: 'GROUND',
      ballType: 'LEATHER',
    };
    startMatch(
      first,
      cfg,
      'Match ' + n,
      { winnerTeamId: sides[0].teamId, decision: 'BAT' },
      {
        battingTeamId: sides[0].teamId,
        strikerId: sides[0].squad[0]!.playerId,
        nonStrikerId: sides[0].squad[1]!.playerId,
        bowlerId: sides[1].squad[0]!.playerId,
        isSuperOver: false,
      },
    );
  }
  first.db.run('update matches set updated_at=updated_at-86400000');
  link(first, owner, true);
  let dropped = false;
  await expect(
    sync(first, async (path, body) => {
      const value = await request(path, body);
      if (!dropped && path === '/sync/push') {
        dropped = true;
        throw Error('Connection lost');
      }
      return value;
    }),
  ).rejects.toThrow('Connection lost');
  await sync(first, request);
  link(second, owner, true);
  await sync(second, request);
  for (const t of ['matches', 'match_events', 'match_squads', 'teams', 'players'])
    expect(second.db.all('select * from ' + t + ' order by 1,2,3')).toEqual(
      first.db.all('select * from ' + t + ' order by 1,2,3'),
    );
}, 120000);
it('EC-086 and EC-087 merge guest and cloud rows, sign out keeping the scorebook and reconnect without duplicates', async () => {
  disconnect(second);
  const [guest] = second.quickAdd('Guest player');
  const before = second.listPlayers().length;
  link(second, owner, true);
  await sync(second, request);
  await sync(first, request);
  expect(first.listPlayers().find((p) => p.id === guest)).toBeTruthy();
  expect(second.listPlayers()).toHaveLength(before);
}, 120000);
it('EC-088 and EC-075 append while linking and replay clock-skewed deliveries in match sequence', async () => {
  disconnect(first);
  const state = loadMatch(first, id);
  link(first, owner, true);
  const skewed = new SquadRepository(
    first.db,
    first.device,
    v7,
    () => state.events[0]!.createdAt - 3600000,
  );
  const active = sync(first, request);
  appendCommands(skewed, state, [
    { type: 'PENALTY', payload: { toTeamId: state.initialConfig.teams[0].teamId, runs: 5 } },
  ]);
  await active;
  await sync(second, request);
  expect(loadMatch(second, id).events.map((e) => e.seq)).toEqual([1, 2, 3]);
}, 120000);
it('EC-072 and EC-073 protect a scorer handover and preserve late local events in an exportable fork', async () => {
  const lease = '/matches/' + id + '/scorer/claim';
  expect(await request(lease, { deviceId: second.device, takeover: true })).toMatchObject({
    ok: false,
  });
  await db.execute(
    sql`update scorer_lease set expires_at=now()-interval '1 hour' where match_id=${id}`,
  );
  expect(await request(lease, { deviceId: second.device, takeover: true })).toMatchObject({
    ok: true,
  });
  const state = loadMatch(first, id);
  appendCommands(first, state, [{ type: 'MATCH_END', payload: { kind: 'NO_RESULT' } }]);
  await sync(first, request);
  expect(setting(first.db, 'scorer/' + id)).toBe('fork');
  expect(loadMatch(first, id).events).toHaveLength(4);
  expect(() => appendCommands(first, loadMatch(first, id), [])).toThrow('read-only');
  expect(loadMatch(second, id).events).toHaveLength(3);
  const shared = (await request('/matches/' + id + '/share', {})) as { shareCode: string };
  expect(shared.shareCode).toMatch(/^[A-Z2-9]{6}$/);
  expect((await app.request('/live/' + shared.shareCode)).status).toBe(200);
  expect((await app.request('/v1/sync/pull')).status).toBe(401);
}, 30000);
it('EC-074 resolves concurrent row edits by updated time, version and device', async () => {
  const p = first.listPlayers()[0]!;
  first.savePlayer({ name: 'Earlier' }, p.id);
  second.savePlayer({ name: 'Later' }, p.id);
  second.db.run('update players set updated_at=updated_at+10000 where id=?', p.id);
  await sync(second, request);
  await sync(first, request);
  expect(first.listPlayers().find((x) => x.id === p.id)?.name).toBe('Later');
});
it('replaces guest data from the cloud, then removes the device copy on sign-out', async () => {
  const third = phone();
  third.quickAdd('Guest only');
  link(third, owner, false);
  await sync(third, request);
  expect(third.listPlayers().some((p) => p.name === 'Guest only')).toBe(false);
  expect(third.db.all('select id from matches')).toHaveLength(100);
  disconnect(third, true);
  expect(third.listPlayers()).toHaveLength(0);
  await sync(third, async () => {
    throw Error('Guest initiated a network call');
  });
  expect(first.listPlayers().length).toBeGreaterThan(0);
  third.quickAdd('Local only');
  expect(() => eraseGuest(third, '')).toThrow('ERASE');
  expect(third.listPlayers()).toHaveLength(1);
  eraseGuest(third, 'ERASE');
  expect(third.listPlayers()).toHaveLength(0);
});
it('allows cancellation during the seven-day grace period and purges only expired cloud data', async () => {
  await request('/me', undefined, 'DELETE');
  expect((await call('/v1/sync/pull')).status).toBe(409);
  await cloud.purgeExpiredAccounts();
  expect(await request('/me')).toMatchObject({ id: owner });
  await request('/me/cancel-deletion', {});
  expect(await request('/me')).toMatchObject({ deletionDue: null });
  await request('/me', undefined, 'DELETE');
  await db.execute(
    sql`update cloud_deletion set due_at=now()-interval '1 second' where owner_user_id=${owner}`,
  );
  await cloud.purgeExpiredAccounts();
  expect((await call('/v1/me')).status).toBe(401);
  expect(
    (await db.execute(sql`select key from matches where owner_user_id=${owner}`)).rows,
  ).toHaveLength(0);
  expect(first.db.all('select id from matches')).toHaveLength(100);
});
