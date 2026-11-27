# Tech Stack (locked)

Use the **latest stable** version of each package at project start, and check each library's current docs for setup steps.

| Layer | Choice | Why |
|---|---|---|
| Mobile framework | **React Native via Expo** (latest SDK, dev client builds, EAS Build) | One codebase for Android + iOS, fast iteration, OTA updates |
| Navigation | **Expo Router** (file-based) | Simple, typed routes, deep links for shared matches |
| Language | **TypeScript (strict)** everywhere | One language for app, engine and API |
| Local database | **SQLite** via `expo-sqlite` + **Drizzle ORM** (live queries) | Real relational DB on the phone. This is the offline source of truth |
| UI state | **Zustand** | Tiny and simple, good for scoring session state |
| Server state | **TanStack Query** | Caching/retries for API calls |
| Animations | **react-native-reanimated** + **react-native-gesture-handler** | 60fps premium motion, swipe/long-press |
| Charts / graphics | **@shopify/react-native-skia** + **victory-native** (Skia-based) | Fast custom charts: worm, manhattan, wagon wheel |
| Lists | **@shopify/flash-list** | Smooth long lists (ball-by-ball, players) |
| Bottom sheets | **@gorhom/bottom-sheet** | Wicket flow, extras, pickers |
| Styling | **StyleSheet + design tokens** (`packages/ui/tokens.ts`); optionally **Unistyles** | Predictable and fast. No runtime CSS-in-JS overhead |
| Icons | **lucide-react-native** + custom cricket SVGs | Clean, consistent |
| Fonts | **Inter** (UI) + **Barlow Condensed** (scoreboard numbers), via `expo-font` | Premium sports look, tabular numbers |
| Device | `expo-haptics`, `expo-keep-awake`, `expo-image-picker`, `expo-sharing`, `react-native-view-shot`, `expo-file-system`, `@react-native-community/netinfo` | Haptics, screen-on while scoring, photos, share scorecard image, backup files, online detection |
| Validation | **zod** | Shared schemas for events, API and imports |
| Engine tests | **Vitest** | Fast, pure TS |
| E2E tests | **Maestro** | Simple YAML mobile flows |
| Backend | **Hono** on Node (TypeScript) | Small, fast, runs anywhere (Railway/Render/Fly/Vercel/Cloudflare) |
| Database (cloud) | **Neon** (serverless Postgres) + **Drizzle** (`@neondatabase/serverless` driver) | Free tier, branching for dev/preview, plain Postgres |
| Auth | **Better Auth** (Expo integration; Google + phone OTP), **optional** for the user | Self-hosted, lives in our Postgres. Users can score without an account |
| Media (later) | Cloudflare R2 (S3-compatible) | Player photos / team logos |
| Monorepo | **pnpm workspaces + Turborepo** | Share engine + types between app and API |
| Error tracking | Sentry (Expo + Node) | Crash reports from the field |

## Decisions in plain words

### Why not FastAPI?
FastAPI is great, but the app must calculate everything **offline on the phone**, so the scoring engine has to be TypeScript anyway. If the backend were Python, we'd write every cricket rule twice (TS + Python) and the two would slowly drift apart. With a TS backend, the **exact same engine package** runs on the phone and on the server.

### Why not Next.js?
Next.js is a website framework. We don't need a website, so it would just be a heavy way to host an API. Hono gives us the API without the web baggage. (If we ever want a public "live score" web page, we can add a tiny web app later.)

### Can the app talk to Neon directly?
**No.** The database password would have to ship inside the app, and anyone could extract it and read or delete everything. The phone talks to our API; the API talks to Neon. Neon's serverless driver is meant for server/edge code.

### Is Neon a good choice?
Yes. It's normal Postgres (no lock-in), it scales to zero (cheap), and branching gives every PR its own throwaway DB copy. The one catch is a cold start after idle, which is fine because the app never waits on the server.

### Offline-first approach
SQLite on the phone is the source of truth. Balls are stored as an append-only **event log**, and sync means "push my new events, pull others' changes". Events never conflict, because each has a unique ID and only one device scores a match at a time (scorer lock). See OFFLINE_SYNC.md.

### Alternative considered: PowerSync / ElectricSQL
These are ready-made Postgres↔SQLite sync engines. They're good, but they add a paid or self-hosted service. Our event-log design makes custom sync simple, so we start custom and can switch later if needed.
