# Decisions Log

| Date | Decision | Why |
|---|---|---|
| 2026-11-27 | TS backend (Hono) instead of FastAPI | One shared scoring engine for phone + server |
| 2026-11-27 | Event-sourced scoring | Reliable undo/edit, crash safety, conflict-free sync |
| 2026-11-27 | App never connects to Neon directly | DB credentials would leak from the app bundle |
| 2026-11-27 | No-account first; sign-in optional; backup files for everyone | Gully users often won't sign up. Backups protect their data anyway |
| 2026-11-27 | Place the monorepo beside CLAUDE.md in the supplied project directory | Workspace commands, CI, and the existing relative documentation paths share one root. |
| 2026-11-27 | Use Expo SDK 58's supported native package versions and TypeScript 6.0.3 | The Expo template specifies TypeScript 6.0 and the current typescript-eslint peer range excludes TypeScript 7. The lockfile records the compatible versions. |
| 2026-11-27 | Bundle Inter and Barlow Condensed with the mobile app | The first Home screen can display both families in airplane mode. |
| 2026-11-27 | Verify the Android development build on a GitHub-hosted Linux emulator | The development PC has no Android SDK or device. The emulator can open Home in airplane mode with Metro connected over adb and capture each theme. |
