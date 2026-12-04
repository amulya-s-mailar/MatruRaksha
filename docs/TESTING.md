# Testing

Results below are from runs actually executed during development (2026-12-02).

## Executed — passing
| Suite | Command | Result |
|---|---|---|
| Shared (phone, pregnancy dates, SOS message, delivery status, schemas) | `npx vitest run --root packages/shared` | **14 passed** |
| Risk engine (danger signs, BP thresholds, combinations, custom rule sets, validation) | `npx vitest run --root packages/risk-engine` | **16 passed** |
| Translations (Kannada completeness, placeholders, rule reason keys) | `npx vitest run --root packages/translations` | **4 passed** |
| Backend API (supertest, isolated `test.db`) | `npm test -w @matruraksha/backend` | **32 passed** |
| Type-checking (all packages, backend, web) | `tsc --noEmit` | clean |
| Builds | backend esbuild bundle, web/PWA `vite build`, Android `assembleDebug` | succeeded |

Backend tests cover the mandatory scenarios that are server-verifiable:
1. Mother submits a check-in online ✔
3. Offline check-in synchronises via `/sync/push`, duplicates prevented ✔
4. Danger sign → RED, escalation, ASHA notified (notification text free of symptoms) ✔
5. SOS created offline arrives via sync with its device attempts; re-sends idempotent ✔
6. SOS uses available channels; dev fallback never reports "sent" ✔
7. Failed SMS gateway send is retried by the worker and succeeds ✔
8. ASHA receives the emergency (in-app alert DELIVERED on fetch; other ASHAs cannot see it) ✔
9. A mother cannot access another patient's records (REST + sync push/pull) ✔
Plus: auth, password hashing, session revocation, ASHA approval, conflict detection preserving both versions, role restrictions, consent enforcement, SOS lifecycle, webhook auth, admin stats/assignment, hospitals nearby, reminders scope, audit logs, CSV minimisation.

## Not executed (by request — APK delivered without device testing)
- Frontend component / form / navigation / offline UI tests (vitest + Testing Library + fake-indexeddb are installed and configured in `apps/web` — `src/test/setup.ts` — but no specs were written yet).
- Scenario 2 and 10 on a real device (offline check-in on the phone; restart without data loss) — implemented via local SQLite + outbox, not yet verified on hardware.
- Android: permission prompts, GPS, direct SMS + delivery reports, background/locked-screen behaviour of `SosSmsService`, offline operation. Kotlin JVM unit tests exist (`./gradlew testDebugUnitTest`, `SosRulesTest`) but were not run.

## Manual device test checklist
1. Install `dist/MatruRaksha-debug.apk`; start backend on the same Wi-Fi; Settings → Server address.
2. Log in as mother `1000000011`. Grant location, notifications, SMS (Settings).
3. Add a family contact with **your own** second phone number.
4. Airplane mode + mobile network only → hold SOS 3 s → SMS arrives on second phone; status shows Sent → Delivered (if carrier sends reports).
5. Lock the screen right after triggering → SMS still sent (foreground notification visible).
6. Full airplane mode → SOS → event saved, SMS FAILED `no_service`, retried; turn network on → event reaches server (admin → Emergency history).
7. Offline check-in → "Saved on this phone" → reconnect → "Synced", ASHA sees it.
8. Kill and restart the app offline → data still present.
9. ASHA `1000000002` with app open → red SOS banner + notification within ~20 s; Acknowledge → mother notified.
