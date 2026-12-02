import { serve } from '@hono/node-server';
import { init } from '@sentry/node';
import { app } from './app.ts';
import { drizzle } from 'drizzle-orm/neon-serverless';
import { Pool } from '@neondatabase/serverless';
import { makeAuth } from './auth.ts';
import { cloudApp } from './routes.ts';
import { Cloud } from './cloud.ts';
import { migrateCloud } from './migrations.ts';

async function start() {
  if (process.env.SENTRY_DSN)
    init({
      dsn: process.env.SENTRY_DSN,
      maxBreadcrumbs: 0,
      defaultIntegrations: false,
      tracesSampleRate: 0,
      beforeSend: (event) => ({
        type: event.type,
        ...(event.event_id && { event_id: event.event_id }),
        level: 'error',
        message: 'PitchPro API failure',
      }),
    });
  if (!process.env.DATABASE_URL) return app;
  const db = drizzle(new Pool({ connectionString: process.env.DATABASE_URL }));
  await migrateCloud(db);
  const cloud = new Cloud(db);
  const purge = () => cloud.purgeExpiredAccounts();
  await purge();
  setInterval(() => {
    void purge().catch(() => console.error('Cloud deletion retry pending'));
  }, 60000).unref();
  return cloudApp(cloud, makeAuth(db, process.env));
}
serve({ fetch: (await start()).fetch, port: Number(process.env.PORT ?? 3000) });
