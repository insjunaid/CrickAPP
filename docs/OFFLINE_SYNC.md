# Offline-first & Sync

## Principles
1. **The phone is the source of truth for its own data.** SQLite holds everything. The app is 100% usable with no account and no internet, forever.
2. **The cloud is a backup + sharing layer**, enabled only when the user signs in.
3. **Sync never blocks the UI.** It runs in the background; failures retry quietly with a small status dot.

## What syncs, and how conflicts are handled
| Data | Strategy | Why it's safe |
|---|---|---|
| `match_events` | Append-only, idempotent by `id` | Events are never edited, so there's nothing to conflict |
| players, teams, venues, tournaments, fixtures, squads | Row-level **last-write-wins** by `(updated_at, version, device_id)` | Simple; such edits are rare and low-stakes |
| Caches (performances…) | **Not synced.** Each side rebuilds from events | No drift possible |
| Photos (P2) | Upload to R2, sync only the URL | Keeps the DB small |

## Scorer lock (one writer per match)
- When a match starts on a signed-in device, it claims a **scorer lease** (`POST /matches/:id/scorer/claim`). Offline? It claims locally and confirms on the next sync.
- Other devices see the match as **read-only live** (polling every 5 s, or SSE).
- "Take over scoring" → the server moves the lease (the current scorer gets a prompt if online; it auto-transfers if the lease has expired, after 10 min of no events).
- The server **rejects** events from a device that doesn't hold the lease. That device shows "Scoring moved to Rahul's phone" and keeps a local read-only fork it can export.

## Sync loop
```
trigger: app foreground · network regained · every 60s while LIVE match open · after match complete
1. PUSH: send outbox rows in batches of 200 → server upserts (LWW) / inserts events (ON CONFLICT (id) DO NOTHING)
   → mark outbox rows done; failures: exponential backoff (max 5 min)
2. PULL: GET /sync/pull?cursor=X → rows changed since cursor (server_seq) → apply locally
   (LWW for rows; insert-ignore for events) → rebuild caches for affected matches → save the new cursor
```
- Device ID: generated once and stored in SecureStore.
- First sign-in on a device with existing local data → "Upload my matches to my account" (merges into the cloud account).
- Signing in on a new phone → full pull, then caches rebuild locally (progress bar).

## No-account backup
Backup files, auto local backups, reminders, and the guest → account upgrade/merge are all specified in **ACCOUNTS_AND_BACKUP.md**. They reuse the same merge rules as sync (events insert-ignore, rows LWW).

## Crash safety
- Every event insert is its own SQLite transaction and is committed **before** the UI shows the result.
- On launch: if any match is LIVE → show a "Resume match" card on Home.
- Use SQLite WAL mode.

## Testing sync
- Unit: LWW merge function, idempotent event insert, cursor paging
- Integration: two simulated devices + the API on a Neon branch (one branch per CI run)
- Chaos: kill the network mid-push; duplicate pushes; out-of-order pulls
