# Security & Privacy

> This software processes sensitive maternal health data. Before real-world deployment obtain review against the **Digital Personal Data Protection Act, 2023**, applicable health-data guidelines (e.g. ABDM / NDHM policies), state health department requirements, and a professional security assessment.

## Implemented controls
- **Authentication:** bcrypt (cost 12) password hashes; HS256 JWT bound to a server-side `Session` (revocable on logout / disable); configurable expiry (`JWT_TTL_HOURS`, default 7 days); constant-time-ish login with dummy hash; rate limiting on login/register (20 / 15 min / IP).
- **Authorization:** role guards + a single patient-scope function (`services/access.ts`): mothers → own record, ASHA → assigned patients, admin → all. Out-of-scope ids return 404. Sync push and pull use the same scope. Covered by automated tests.
- **ASHA onboarding:** self-registered ASHA accounts are `PENDING` until an admin approves.
- **Validation:** Zod on every request body and query; unknown keys are stripped; 1 MB body limit.
- **Transport:** helmet headers; CORS allow-list; release Android builds forbid cleartext (debug-only override for LAN testing); deploy behind HTTPS.
- **Logging:** request logs contain method, route, status, duration and user id only — never bodies, query strings, names, phones or symptoms. Prisma query logging disabled.
- **Audit log:** login/logout/failed login, patient view/create/update, assignment, check-in creation, SOS trigger/ack/resolve/cancel, rule-set changes, report exports, user status changes. Metadata never includes clinical content.
- **Data minimisation:** SOS SMS contains no medical info; push/notification text contains no symptoms (may show on lock screens); CSV exports exclude names/phones and neutralise formula injection; admin user list masks phones; delivery attempts store masked numbers; voice recordings stay on the device and are never uploaded.
- **Consent:** mothers must consent to data processing at registration (version + timestamp stored); SMS-to-family consent is separate and enforced on both device and server.
- **Device storage:** Android local DB is SQLCipher-encrypted with a random per-install key stored by the plugin in Keystore-backed encrypted preferences; `allowBackup=false` and data-extraction rules exclude all app data from cloud backup / device transfer. Offline login uses a PBKDF2-SHA256 (150k iterations, random salt) verifier — the password is never stored. A different user logging in on a shared phone wipes the previous user's local records.
- **Secrets:** no secrets in `VITE_*` variables (they ship to devices); SMS/FCM credentials live only on the server; `.env`, keystores and `google-services.json` are git-ignored.

## Known limitations / to do before production
- Browser PWA storage (IndexedDB) is not encrypted — recommend the Android app for patients; use the PWA on managed devices.
- JWT is a bearer token without refresh-token rotation; consider shorter access tokens + refresh tokens.
- No MFA for admins; add before production.
- Penetration test, threat model and DPIA not yet performed.
