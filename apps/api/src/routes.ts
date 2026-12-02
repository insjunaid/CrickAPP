import { Hono } from 'hono';
import { captureException } from '@sentry/node';
import { bodyLimit } from 'hono/body-limit';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { pushSchema } from 'shared';
import { Cloud } from './cloud.ts';
import { replay, liveSummary } from 'engine';
import type { makeAuth } from './auth.ts';
export function cloudApp(cloud: Cloud, auth: ReturnType<typeof makeAuth>) {
  const app = new Hono<{ Variables: { owner: string } }>();
  app.use('*', bodyLimit({ maxSize: 12 * 1024 * 1024 }));
  app.onError((e, c) => {
    if (e instanceof z.ZodError || e instanceof SyntaxError)
      return c.json({ error: 'Invalid request' }, 400);
    if (process.env.SENTRY_DSN) captureException(e);
    return c.json({ error: 'Request could not be completed' }, 500);
  });
  app.get('/v1/health', (c) => c.json({ status: 'ok' }));
  app.get('/live/:code', async (c) => {
    if (!allowed('public', 600)) return c.text('Try again shortly', 429);
    const code = z
      .string()
      .regex(/^[A-Z2-9]{6}$/)
      .parse(c.req.param('code'));
    const live = await cloud.live(code);
    if (!live) return c.text('Link unavailable', 404);
    const state = replay(live.config, live.events);
    const score = state.ok ? liveSummary(state.state) : null;
    const line = score
      ? score.score + '/' + score.wickets + ' (' + score.overs + ' overs)'
      : 'Waiting for play';
    c.header('Cache-Control', 'no-store');
    return c.html(
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="5"><title>PitchPro live score</title><style>body{background:#0a0e13;color:white;font:1.2rem system-ui;padding:8vw}strong{font-size:2.5rem}</style><main><h1>PitchPro live score</h1><p>Match ' +
        code +
        '</p><strong>' +
        line +
        '</strong><p>Updates every five seconds</p></main></html>',
    );
  });
  app.on(['POST', 'GET'], '/api/auth/*', (c) => auth.handler(c.req.raw));
  const limits = new Map<string, { end: number; n: number }>();
  function allowed(key: string, limit: number) {
    const now = Date.now();
    let stat = limits.get(key);
    if (!stat || stat.end <= now) {
      if (limits.size > 1000) for (const [k, v] of limits) if (v.end <= now) limits.delete(k);
      stat = { end: now + 60000, n: 0 };
      limits.set(key, stat);
    }
    return ++stat.n <= limit;
  }
  app.get('/v1/live/:code', async (c) => {
    if (!allowed('public', 600)) return c.json({ error: 'Try later' }, 429);
    const code = z
      .string()
      .regex(/^[A-Z2-9]{6}$/)
      .parse(c.req.param('code'));
    const live = await cloud.live(code);
    return live ? c.json(live) : c.json({ error: 'Link unavailable' }, 404);
  });
  app.use('/v1/*', async (c, next) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ error: 'Sign in required' }, 401);
    c.set('owner', session.user.id);
    if (!allowed(session.user.id, 600)) return c.json({ error: 'Try later' }, 429);
    const deletion = (
      await cloud.db.execute(
        sql`select due_at from cloud_deletion where owner_user_id=${session.user.id}`,
      )
    ).rows[0];
    if (deletion && c.req.path !== '/v1/me' && c.req.path !== '/v1/me/cancel-deletion')
      return c.json({ error: 'Account deletion scheduled' }, 409);
    await next();
  });
  app.get('/v1/me', async (c) =>
    c.json({
      id: c.get('owner'),
      deletionDue:
        (
          await cloud.db.execute(
            sql`select due_at from cloud_deletion where owner_user_id=${c.get('owner')}`,
          )
        ).rows[0]?.due_at ?? null,
    }),
  );
  app.delete('/v1/me', async (c) => {
    await cloud.db.execute(
      sql`insert into cloud_deletion values(${c.get('owner')},now()+interval '7 days') on conflict do nothing`,
    );
    return c.json({ scheduled: true });
  });
  app.post('/v1/me/cancel-deletion', async (c) => {
    await cloud.db.execute(
      sql`delete from cloud_deletion where owner_user_id=${c.get('owner')} and due_at>now()`,
    );
    return c.json({ ok: true });
  });
  app.post('/v1/sync/push', async (c) =>
    c.json(await cloud.push(c.get('owner'), pushSchema.parse(await c.req.json()))),
  );
  app.get('/v1/sync/pull', async (c) => {
    const cursor = z
        .string()
        .regex(/^\d{1,18}$/)
        .parse(c.req.query('cursor') ?? '0'),
      limit = z.coerce
        .number()
        .int()
        .min(1)
        .max(500)
        .parse(c.req.query('limit') ?? 500);
    return c.json(await cloud.pull(c.get('owner'), cursor, limit));
  });
  app.post('/v1/matches/:id/scorer/claim', async (c) => {
    const p = z
      .object({ deviceId: z.uuidv7(), takeover: z.boolean().default(false) })
      .parse(await c.req.json());
    const lease = await cloud.claim(
      c.get('owner'),
      z.uuidv7().parse(c.req.param('id')),
      p.deviceId,
      p.takeover,
    );
    return c.json(lease, lease.ok ? 200 : 409);
  });
  app.post('/v1/matches/:id/scorer/release', async (c) => {
    const p = z.object({ deviceId: z.uuidv7() }).parse(await c.req.json());
    await cloud.release(c.get('owner'), z.uuidv7().parse(c.req.param('id')), p.deviceId);
    return c.json({ ok: true });
  });
  app.post('/v1/matches/:id/share', async (c) => {
    const code = await cloud.share(c.get('owner'), z.uuidv7().parse(c.req.param('id')));
    return code ? c.json({ shareCode: code }) : c.json({ error: 'Sync the match first' }, 404);
  });
  return app;
}
