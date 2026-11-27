# Accounts & Backup: no-account first, sign-in optional

## The rule
The app is **fully usable forever without an account**. Signing in is an optional upgrade that adds cloud backup + sync. It never unlocks a "core" feature, and the app never nags users with a login wall.

| Feature | No account | Signed in |
|---|---|---|
| Scoring, undo/edit, all match types | ✅ | ✅ |
| Career stats, analysis, awards | ✅ | ✅ |
| Tournaments, points table, leaderboards | ✅ | ✅ |
| Share scorecard image / PDF | ✅ | ✅ |
| **Backup file export/import** | ✅ | ✅ |
| **Auto local backup** (on-device copies) | ✅ | ✅ |
| Automatic cloud backup | — | ✅ |
| Same data on multiple phones | — | ✅ |
| Live match link for viewers | — | ✅ |
| Co-scorers on a tournament / scorer handover | — | ✅ |
| Claim your player profile | — | ✅ |

## Mode 1: No account (the default)
- On first launch, onboarding ends with a big **"Start scoring"** button. "Sign in" is a small secondary link ("Back up to the cloud, optional").
- All data lives in on-device SQLite (see OFFLINE_SYNC.md).

### Backup file (manual)
- Settings → Backup → **Export backup** → creates `pitchpro-backup-YYYY-MM-DD.pitchpro` (zipped JSON: all tables except caches, plus `schemaVersion`, `appVersion`, `exportedAt`, `deviceId`, and a checksum) → OS share sheet (Google Drive, WhatsApp, Files, email).
- **Import backup**: pick the file → validate (zod + checksum) → show a preview ("142 matches, 38 players, 3 tournaments") → choose **Merge** (default: insert-ignore events, last-write-wins rows) or **Replace** (wipe local, then restore; requires typing "REPLACE") → migrate the schema if the file is older → rebuild caches with a progress bar.
- Importing a backup made by a newer app version → "Update the app to restore this backup."
- The app can also be opened *from* a backup file (register the `.pitchpro` file type / share target).

### Auto local backup (safety net, no account needed)
- After each completed match (and once a day max), write a rolling backup into the app's documents folder. Keep the last 5.
- Settings → Backup → "Restore from auto-backup" (helps after a bad import or accidental delete).
- Note in the UI: *auto-backups are deleted if you uninstall the app. Export a file or sign in to keep data safe.*

### Gentle reminders (never blocking)
- After the 3rd completed match, and then every 30 days without a backup: a dismissible Home card "Keep your stats safe → Export file · Sign in". "Don't show again" is respected.
- Backup status always visible in Settings: "Last backup: 3 days ago (file)" or "Synced 2 min ago".

## Mode 2: Signed in (optional)
- Sign in with Google or phone OTP (Better Auth) from Settings, from a reminder card, or when using a signed-in-only feature (live link, co-scorer). That is the only place a sign-in prompt appears inline, and it's a sheet, not a wall: "Live links need a free account. Sign in / Not now".
- **Guest → account upgrade:** on the first sign-in, if local data exists → "Upload your 142 matches to your account?" (Yes by default). Everything uploads via the normal sync push; local data stays.
- **New phone:** sign in → full pull → caches rebuild → done.
- **Phone already has guest data AND the account has cloud data:** → "Merge both" (default, safe because IDs are unique and events never conflict) or "Use cloud only" (local is exported to an auto-backup first, then replaced).
- Sync runs in the background (OFFLINE_SYNC.md). Offline while signed in works exactly like guest mode; it syncs later.
- File export/import still works while signed in.

## Sign out & delete
- **Sign out** → ask: "Keep data on this phone" (default; the app returns to guest mode with all data) or "Remove data from this phone" (cloud copy stays).
- **Delete account** (Settings → Account) → deletes all cloud data after a confirmation + 7-day grace period; local data stays unless the user also chooses "Erase this phone". Required for store policies and privacy laws.
- **Erase all local data** (guest mode) → offers an export first, then asks the user to type "ERASE".

## Privacy
- Guest mode sends nothing to our servers (crash reports via Sentry are opt-in, with no personal data).
- Player phone numbers are stored only if entered and are never shown in shared images.
- Backup files are plain zipped JSON (users can read their own data); optional password encryption is P2.

## Edge cases (add tests)
- **EC-081** Export → uninstall → reinstall → import → identical stats.
- **EC-082** Import the same backup twice (Merge) → no duplicates.
- **EC-083** Import a corrupted/edited file → checksum fails → clear error, nothing changed.
- **EC-084** Import an older-schema backup → migrated, then restored.
- **EC-085** Guest with 100 matches signs in → all uploaded; a second phone signs in → identical data.
- **EC-086** Guest data on a phone + different cloud data → Merge → union of both, no duplicates.
- **EC-087** Sign out with "Keep data" → guest mode with everything intact; signing in again doesn't duplicate.
- **EC-088** Live match running while signing in → scoring is uninterrupted; events sync after.
- **EC-089** Low storage during export → friendly error, no partial file left behind.
