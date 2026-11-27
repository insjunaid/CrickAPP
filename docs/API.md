# API (apps/api, Hono + Drizzle + Neon)

Base: `/v1`. JSON. Auth via Better Auth session (bearer token stored in SecureStore on the device). Request and response bodies are validated with zod schemas from `packages/shared`.

## Auth (Better Auth)
- `/api/auth/*`: handled by Better Auth (Google sign-in, phone OTP)
- `GET /v1/me`: profile + linked player profile
- `DELETE /v1/me`: schedule account + cloud data deletion (7-day grace)
- Every endpoint is optional for the app: all core features work without calling the API

## Sync
- `POST /v1/sync/push`: `{ deviceId, rows: [{table, row}], events: MatchEvent[] }`
  → `{ accepted: string[], rejected: [{id, reason: 'NO_SCORER_LEASE'|'INVALID'|...}] }`
  - Server re-validates event streams with `packages/engine` replay (it rejects impossible streams)
- `GET /v1/sync/pull?cursor=<server_seq>&limit=500` → `{ rows, events, nextCursor, hasMore }`

## Matches
- `POST /v1/matches/:id/scorer/claim` → `{ leaseUntil }` or 409 with the current holder
- `POST /v1/matches/:id/scorer/release`
- `POST /v1/matches/:id/share` → `{ shareCode }` (6 chars)
- `GET /v1/live/:shareCode` → public, read-only `{ config, events }` (the app replays them locally) · `GET /v1/live/:shareCode/stream` (SSE, optional)

## Tournaments (collaboration)
- `POST /v1/tournaments/:id/invite` → `{ code }` · `POST /v1/tournaments/join` `{ code }` → adds a collaborator (co-scorer)
- `GET /v1/tournaments/:id/table` and `/leaderboards`: server-computed (same engine) for viewers who aren't synced

## Players
- `POST /v1/players/:id/claim`: link a player to the signed-in user (owner approves)
- `GET /v1/players/:id/public`: public career card (opt-in)

## Jobs
- `recomputeStats(matchId)` after accepted events for a completed match (in-process queue to start; a proper queue later)

## Non-functional
- Rate limit per device/user
- All writes go through `owner_user_id` / collaborator checks
- Neon: pooled connection string for the API; separate branches for dev / preview / prod
- Env: `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID/SECRET`, SMS provider keys, `SENTRY_DSN`
