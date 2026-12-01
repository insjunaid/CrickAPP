import { sql, type SQL } from 'drizzle-orm';
import { randomInt } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import {
  cloudTables,
  newer,
  rowKey,
  configSchema,
  type CloudRow,
  type MatchEvent,
  pushSchema,
  pullSchema,
} from 'shared';
import { replay } from 'engine';
import type { z } from 'zod';
import type { CloudDB, SQLConnection } from './migrations.ts';

async function read<T>(tx: SQLConnection, query: SQL) {
  return (await tx.execute(query)).rows as T[];
}
const lock = (tx: SQLConnection, owner: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${owner},0))`);
const matchEvents = (tx: SQLConnection, owner: string, id: string) =>
  read<{ payload: MatchEvent }>(
    tx,
    sql`select payload from match_events where owner_user_id=${owner} and payload->>'matchId'=${id} order by (payload->>'seq')::int`,
  );
export class Cloud {
  async purgeExpiredAccounts() {
    return this.db.execute(
      sql`delete from "user" where id in(select owner_user_id from cloud_deletion where due_at<=now())`,
    );
  }
  constructor(readonly db: CloudDB) {}
  async claim(owner: string, id: string, device: string, takeover: boolean) {
    return this.db.transaction(async (tx) => {
      await lock(tx, owner);
      const [lease] = await read<{ device_id: string; expires_at: Date; expired: boolean }>(
        tx,
        sql`select *,expires_at<=now() as expired from scorer_lease where owner_user_id=${owner} and match_id=${id}`,
      );
      if (lease && lease.device_id !== device && (!takeover || !lease.expired))
        return { ok: false, deviceId: lease.device_id, leaseUntil: lease.expires_at };
      const [fresh] = await read<{ expires_at: Date }>(
        tx,
        sql`insert into scorer_lease values(${owner},${id},${device},now()+interval '10 minutes') on conflict(owner_user_id,match_id) do update set device_id=excluded.device_id,expires_at=excluded.expires_at returning expires_at`,
      );
      return { ok: true, deviceId: device, leaseUntil: fresh!.expires_at };
    });
  }
  release(owner: string, id: string, device: string) {
    return this.db.execute(
      sql`delete from scorer_lease where owner_user_id=${owner} and match_id=${id} and device_id=${device}`,
    );
  }
  async push(owner: string, p: z.infer<typeof pushSchema>) {
    return this.db.transaction(async (tx) => {
      await lock(tx, owner);
      const accepted: string[] = [],
        rejected: { id: string; reason: 'INVALID' | 'NO_SCORER_LEASE' }[] = [];
      let refresh = false;
      for (const entry of p.rows) {
        const key = rowKey(entry),
          table = sql.identifier(entry.table),
          id = entry.table + '/' + key;
        const [old] = await read<{ payload: CloudRow['row'] }>(
          tx,
          sql`select payload from ${table} where owner_user_id=${owner} and key=${key}`,
        );
        if (old && entry.table === 'matches' && old.payload.config_json !== entry.row.config_json) {
          rejected.push({ id, reason: 'INVALID' });
          continue;
        }
        if (!old || newer(entry.row, old.payload) > 0) {
          if (entry.table === 'matches') {
            const [holder] = await read<{ device_id: string }>(
              tx,
              sql`select device_id from scorer_lease where owner_user_id=${owner} and match_id=${key}`,
            );
            if (holder?.device_id !== p.deviceId) {
              rejected.push({ id, reason: 'NO_SCORER_LEASE' });
              continue;
            }
          }
          await tx.execute(
            sql`insert into ${table}(owner_user_id,key,payload) values(${owner},${key},${JSON.stringify(entry.row)}::jsonb) on conflict(owner_user_id,key) do update set payload=excluded.payload,server_seq=excluded.server_seq`,
          );
        }
        if (old && newer(entry.row, old.payload) < 0) refresh = true;
        accepted.push(id);
      }
      const groups = new Map<string, MatchEvent[]>();
      for (const e of p.events) {
        const g = groups.get(e.matchId) ?? [];
        g.push(e);
        groups.set(e.matchId, g);
      }
      for (const [id, batch] of groups) {
        const history = (await matchEvents(tx, owner, id)).map((r) => r.payload),
          known = new Map(history.map((e) => [e.id, e])),
          pending: MatchEvent[] = [];
        for (const e of batch) {
          const old = known.get(e.id);
          if (!old) {
            pending.push(e);
            known.set(e.id, e);
          } else if (isDeepStrictEqual(old, e)) accepted.push(e.id);
          else rejected.push({ id: e.id, reason: 'INVALID' });
        }
        if (!pending.length) continue;
        const [holder] = await read<{ device_id: string }>(
          tx,
          sql`select device_id from scorer_lease where owner_user_id=${owner} and match_id=${id}`,
        );
        if (holder?.device_id !== p.deviceId) {
          rejected.push(...pending.map((e) => ({ id: e.id, reason: 'NO_SCORER_LEASE' as const })));
          continue;
        }
        const [m] = await read<{ payload: CloudRow['row'] }>(
          tx,
          sql`select payload from matches where owner_user_id=${owner} and key=${id}`,
        );
        pending.sort((a, b) => a.seq - b.seq);
        if (
          !m ||
          pending.some((e, i) => e.seq !== history.length + i + 1) ||
          !replay(JSON.parse(String(m.payload.config_json)), [...history, ...pending]).ok
        ) {
          rejected.push(...pending.map((e) => ({ id: e.id, reason: 'INVALID' as const })));
          continue;
        }
        for (const e of pending) {
          await tx.execute(
            sql`insert into match_events(owner_user_id,key,payload) values(${owner},${e.id},${JSON.stringify(e)}::jsonb)`,
          );
          accepted.push(e.id);
        }
        await tx.execute(
          sql`update scorer_lease set expires_at=now()+interval '10 minutes' where owner_user_id=${owner} and match_id=${id}`,
        );
      }
      return { accepted, rejected, refresh };
    });
  }
  async pull(owner: string, cursor: string, limit: number) {
    const parts = [...cloudTables, 'match_events'].map(
      (t) =>
        sql`select ${t}::text as kind,server_seq,payload from ${sql.identifier(t)} where owner_user_id=${owner} and server_seq>${cursor}::bigint`,
    );
    const data = await read<{ kind: string; server_seq: string; payload: unknown }>(
      this.db,
      sql`select * from (${sql.join(parts, sql.raw(' union all '))}) changes order by server_seq limit ${limit + 1}`,
    );
    const page = data.slice(0, limit);
    return pullSchema.parse({
      rows: page
        .filter((r) => r.kind !== 'match_events')
        .map((r) => ({ table: r.kind, row: r.payload })),
      events: page.filter((r) => r.kind === 'match_events').map((r) => r.payload),
      nextCursor: String(page.at(-1)?.server_seq ?? cursor),
      hasMore: data.length > limit,
    });
  }
  async share(owner: string, id: string) {
    return this.db.transaction(async (tx) => {
      await lock(tx, owner);
      if (
        !(
          await read(
            tx,
            sql`select 1 from matches where owner_user_id=${owner} and key=${id} and payload->>'deleted_at' is null`,
          )
        ).length
      )
        return null;
      const [old] = await read<{ code: string }>(
        tx,
        sql`select code from live_share where owner_user_id=${owner} and match_id=${id}`,
      );
      if (old) return old.code;
      for (;;) {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
          code = Array.from({ length: 6 }, () => chars[randomInt(chars.length)]).join('');
        if (
          (
            await read(
              tx,
              sql`insert into live_share values(${owner},${id},${code}) on conflict do nothing returning code`,
            )
          ).length
        )
          return code;
      }
    });
  }
  async live(code: string) {
    const [m] = await read<{ owner: string; id: string; config: string }>(
      this.db,
      sql`select s.owner_user_id owner,m.key id,m.payload->>'config_json' config from live_share s join matches m on m.owner_user_id=s.owner_user_id and m.key=s.match_id::text where s.code=${code} and m.payload->>'deleted_at' is null`,
    );
    return m
      ? {
          config: configSchema.parse(JSON.parse(m.config)),
          events: (await matchEvents(this.db, m.owner, m.id)).map((r) => r.payload),
        }
      : null;
  }
}
