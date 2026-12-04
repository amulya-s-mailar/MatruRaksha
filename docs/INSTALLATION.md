# Installation

## Requirements
- Node.js ≥ 20.19 (tested 22.x), npm ≥ 10
- For Android: JDK 21, Android SDK (platform 36, build-tools), `ANDROID_HOME` set (default `~/Android/Sdk`)

## 1. Install
```bash
git clone <repo> matruraksha && cd matruraksha
npm install
```

## 2. Backend
```bash
cp backend/.env.example backend/.env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"   # paste into JWT_SECRET
npm run db:setup          # prisma migrate deploy + synthetic seed
npm run dev:backend       # API on http://0.0.0.0:4000, health: /health
```
Production: `npm run build -w @matruraksha/backend && NODE_ENV=production node backend/dist/server.js` behind HTTPS (reverse proxy).

Optional integrations (`backend/.env`):
- `SMS_PROVIDER=http`, `SMS_HTTP_URL`, `SMS_HTTP_API_KEY`, `SMS_WEBHOOK_SECRET` — server-side SMS gateway. **Default `none`: nothing is sent; attempts are recorded as FAILED `sms_provider_not_configured`.**
- `FCM_SERVICE_ACCOUNT_FILE` — Firebase push. Without it, ASHA alerts use in-app polling + SMS.

## 3. Web / PWA
```bash
cp apps/web/.env.example apps/web/.env     # VITE_API_BASE_URL (not a secret)
npm run dev:web                             # http://localhost:5173
npm run build:web                           # dist with service worker (installable PWA)
npm run preview -w @matruraksha/web         # serve the production build on :4173
```
The server address can also be changed at runtime: **Settings → Server address**.

## 4. Android
See [ANDROID_BUILD.md](ANDROID_BUILD.md). Short version: `npm run android:apk`.

## Demo accounts (synthetic data only)
| Role | Phone | Password |
|---|---|---|
| Admin | 1000000001 | Admin@12345 |
| ASHA (Demo Halli, 3 patients) | 1000000002 | Asha@12345 |
| ASHA (Demo Pura, 1 patient) | 1000000003 | Asha@12345 |
| ASHA (pending approval) | 1000000004 | Asha@12345 |
| Mothers | 1000000011 … 1000000015 | Mother@123 |

Demo phone numbers start with `1` (not a valid Indian mobile prefix), so a demo SOS can never SMS a real person. To test real SMS, add your own family contact with a real number you control.

## Reset the development database
`npm run db:reset -w @matruraksha/backend` (destroys `backend/prisma/dev.db`), then `npm run db:seed -w @matruraksha/backend`.
