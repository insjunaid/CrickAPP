import { sql, type SQL } from 'drizzle-orm';
import { cloudTables } from 'shared';
export interface SQLConnection {
  execute(query: SQL): PromiseLike<{ rows: Record<string, unknown>[] }>;
}
export interface CloudDB extends SQLConnection {
  transaction<T>(fn: (tx: SQLConnection) => Promise<T>): Promise<T>;
}
export async function migrateCloud(db: CloudDB) {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(732136)`);
    const run = (q: string) => tx.execute(sql.raw(q));
    await run('create table if not exists cloud_schema(version integer primary key)');
    if ((await run('select version from cloud_schema where version=1')).rows.length) return;
    const stamp =
      '"createdAt" timestamptz not null default now(), "updatedAt" timestamptz not null default now()';
    const owner = '"userId" text not null references "user"(id) on delete cascade';
    await run(
      'create table "user"(id text primary key,name text not null,email text not null unique,"emailVerified" boolean not null default false,image text,"phoneNumber" text unique,"phoneNumberVerified" boolean default false,' +
        stamp +
        ')',
    );
    await run(
      'create table session(id text primary key,' +
        owner +
        ',token text not null unique,"expiresAt" timestamptz not null,"ipAddress" text,"userAgent" text,' +
        stamp +
        ')',
    );
    await run(
      'create table account(id text primary key,' +
        owner +
        ',"accountId" text not null,"providerId" text not null,"accessToken" text,"refreshToken" text,"idToken" text,"accessTokenExpiresAt" timestamptz,"refreshTokenExpiresAt" timestamptz,scope text,password text,' +
        stamp +
        ',unique("providerId","accountId"))',
    );
    await run(
      'create table verification(id text primary key,identifier text not null,value text not null,"expiresAt" timestamptz not null,' +
        stamp +
        ')',
    );
    await run('create index on verification(identifier)');
    await run('create index on session("userId")');
    await run('create index on account("userId")');
    const scoped = 'owner_user_id text not null references "user"(id) on delete cascade';
    await run('create sequence cloud_seq');
    for (const table of [...cloudTables, 'match_events']) {
      await run(
        'create table ' +
          table +
          '(' +
          scoped +
          ",key text not null,payload jsonb not null,server_seq bigint not null default nextval('cloud_seq'),primary key(owner_user_id,key))",
      );
      await run('create index on ' + table + '(owner_user_id,server_seq)');
    }
    await run(
      "create unique index match_seq on match_events(owner_user_id,(payload->>'matchId'),((payload->>'seq')::int))",
    );
    await run(
      'create table scorer_lease(' +
        scoped +
        ',match_id uuid not null,device_id uuid not null,expires_at timestamptz not null,primary key(owner_user_id,match_id))',
    );
    await run(
      'create table live_share(' +
        scoped +
        ',match_id uuid not null,code text unique not null,primary key(owner_user_id,match_id))',
    );
    await run(
      'create table cloud_deletion(' + scoped + ' primary key,due_at timestamptz not null)',
    );
    await run('insert into cloud_schema values(1)');
  });
}
