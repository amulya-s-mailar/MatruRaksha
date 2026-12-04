# MatruRaksha – Smart Maternal Safety & ASHA Connect

Offline-first maternal health platform for rural India (Kannada + English) connecting **pregnant women**, **ASHA workers**, **administrators** and **family emergency contacts**, with **Emergency SOS** as a first-class feature.

> ⚠️ Screening & referral support only — not a diagnostic system. Clinical rules ship marked **PENDING_CLINICAL_REVIEW** and must be reviewed by qualified maternal-health professionals and legal/privacy reviewers before real-world use. All seed data is synthetic.

## What's inside

| Path | What |
|---|---|
| `apps/web` | React 19 + TypeScript + Vite + Tailwind PWA — mother, ASHA and admin UIs (role-based) |
| `apps/mobile` | Capacitor 8 Android project + Kotlin `MatruSos` plugin (direct SMS, foreground service, dialer) |
| `backend` | Node.js + Express 5 + Prisma + SQLite REST API (JWT, RBAC, sync, SOS delivery engine) |
| `packages/shared` | Zod schemas, enums, SOS message builder, pregnancy/geo/phone helpers (used by client & server) |
| `packages/risk-engine` | Configurable, data-driven GREEN/YELLOW/RED danger-sign rule engine |
| `packages/translations` | Kannada / English dictionaries (Kannada completeness is type-checked) |
| `docs/` | Architecture, API, database, Android build, SOS, security, testing |

## Quick start

```bash
npm install
cp backend/.env.example backend/.env          # set JWT_SECRET
npm run db:setup                               # migrations + synthetic seed data
npm run dev:backend                            # http://localhost:4000
npm run dev:web                                # http://localhost:5173
```

Demo logins (synthetic): admin `1000000001 / Admin@12345`, ASHA `1000000002 / Asha@12345`, mother `1000000011 / Mother@123`.

## Android APK

```bash
npm run android:apk            # or: bash scripts/build-apk.sh http://<backend-ip>:4000
```
Output: `apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk` (copied to `dist/MatruRaksha-debug.apk`).
Signed release: see [docs/ANDROID_BUILD.md](docs/ANDROID_BUILD.md).

## Documentation
[INSTALLATION](docs/INSTALLATION.md) · [ARCHITECTURE](docs/ARCHITECTURE.md) · [API](docs/API_DOCUMENTATION.md) · [DATABASE](docs/DATABASE_SCHEMA.md) · [ANDROID BUILD](docs/ANDROID_BUILD.md) · [SOS](docs/SOS_IMPLEMENTATION.md) · [SECURITY](docs/SECURITY.md) · [TESTING](docs/TESTING.md)
