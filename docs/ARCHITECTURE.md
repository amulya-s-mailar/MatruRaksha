# Architecture

```
 ┌──────────── Android (Capacitor 8) ────────────┐        ┌──────── Backend (Node/Express 5) ────────┐
 │ React PWA (same code as web)                  │  HTTPS │ /api/auth  /patients /checkins /risk      │
 │  ├ Local SQLite (SQLCipher, Keystore secret)  │◀──────▶│ /asha /reminders /hospitals /messages     │
 │  ├ Outbox + sync engine                       │  JWT   │ /sync/push /sync/pull   /sos/*  /admin/*  │
 │  ├ Risk engine (offline)                      │        │ Risk engine (authoritative re-assessment) │
 │  └ MatruSos Kotlin plugin ─ SmsManager, FGS   │        │ SOS delivery engine + retry worker        │
 └───────────────────────────────────────────────┘        │ Prisma ─ SQLite (→ PostgreSQL later)      │
   Browser PWA: sql.js (WASM) persisted to IndexedDB       │ Providers: SMS gateway, FCM (optional)    │
                                                           └───────────────────────────────────────────┘
```

## Key decisions
- **One React app, three role experiences.** `apps/web` contains the mother, ASHA and admin UIs with separate layouts/navigation and route guards. A separate `apps/admin` would duplicate the design system, i18n, API client and auth for no benefit; the admin UI is code-split by route. `apps/mobile` is the Capacitor shell + native code.
- **Shared packages** (`shared`, `risk-engine`, `translations`) are consumed as TypeScript source by Vite (web) and bundled with esbuild (backend), so validation, SOS message format and risk rules are identical on device and server.
- **Offline-first.** Mother and ASHA screens read/write only the on-device SQLite database. Every write goes through `saveLocal()` which atomically updates the record (`sync_status = pending`) and enqueues an outbox operation (coalesced per record). The sync engine pushes then pulls. Admin screens are online-only.
- **Local store** is a document-style replica (`records(entity, id, data JSON, sync metadata)`) of the server's normalised data; the server re-validates every push with the same Zod schemas.
- **Two SQLite drivers behind one interface** (`LocalDb`): `@capacitor-community/sqlite` (encrypted) on Android; `sql.js` + IndexedDB in browsers.
- **Server is authoritative for risk.** The device assesses instantly (never delays emergency advice); the server re-assesses with the admin-managed rule set and its result replaces the local one on sync.
- **Portability.** Enumerations are strings validated by Zod; JSON is stored as text; switching Prisma `provider` to `postgresql` needs no model changes.

## Sync protocol
- Push: `POST /api/sync/push {deviceId, ops[]}`; each op has `opId` (idempotency key), `entity`, `entityId`, `baseUpdatedAt`.
  - Server logs every op in `SyncQueue` → re-sent ops return `DUPLICATE` (lost-response safe).
  - Mutable records: applied only if `server.updatedAt <= baseUpdatedAt`, else `CONFLICT` with the server version; the device keeps both versions and the user chooses (Settings → Sync). The conflicting payload is also preserved server-side in `SyncQueue`.
  - Check-ins, messages, reminder logs: create-only (idempotent on UUID). SOS: merge semantics (location updates, mother's cancel); server-side state (acknowledged/resolved) is never overwritten by a device.
- Pull: `GET /api/sync/pull?since=<serverTime>` returns all records in the caller's scope changed since the cursor (2 s overlap, idempotent upserts). Records with unsent local edits are not overwritten.
- Triggers: app start, every 60 s, connectivity regained, app resumed, after local writes.

## Directory layout
```
backend/src/{config,app,server}.ts
backend/src/modules/<auth|patients|checkins|risk|asha|sos|reminders|sync|hospitals|notifications|messages|admin>
backend/src/{middleware,services,database,routes,utils}
apps/web/src/lib/{db,store,sync,auth,sos}  apps/web/src/pages/{auth,mother,asha,admin,common}
apps/mobile/android/app/src/main/java/org/matruraksha/app/sos/*.kt
```
