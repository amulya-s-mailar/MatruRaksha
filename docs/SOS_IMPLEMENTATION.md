# Emergency SOS Implementation

## User interface (`apps/web/src/pages/mother/SosScreen.tsx`)
- Large red SOS button, **press-and-hold 3 s** with a progress ring (touch, mouse, keyboard). Releasing early shows "SOS not sent" — prevents accidental activation.
- Optional emergency type chips (bleeding, fits, labour pains, breathing…).
- Always-visible **Call 108** (opens the dialer — no permission needed), family contacts with call buttons, assigned ASHA.
- After activation: status screen with GPS coordinates, accuracy, capture time, map link, per-channel delivery status, "saved on phone / received by server" indicator, SMS-app fallback button, retry-failed button, **cancel with confirmation**.
- SOS is reachable from the bottom navigation and the home screen; the check-in shows an immediate emergency prompt (108 / SOS) the moment a danger sign is tapped. The login screen has a Call 108 button.

## Activation workflow (`apps/web/src/lib/sos/service.ts`)
1. New UUID event id; patient id; timestamp; `internetAvailable`.
2. **Saved to local SQLite and flushed before anything else**, and queued in the outbox.
3. Haptic confirmation.
4. Location: native/Browser geolocation, high accuracy, **hard 10 s cap**; falls back to the last fix ≤ 30 min old. Event updated when a fix arrives.
5. Recipients: family contacts with *Alert during SOS* + assigned ASHA phone. Patient SMS consent is respected.
6. Channels, each independent:
   - **Device SMS (Android)** — if SEND_SMS is granted, telephony present, and either offline or "send from this phone even when online" is enabled (default on, for redundancy). `MatruSos.sendSos` starts `SosSmsService`.
   - **Server** — `POST /api/sos/trigger` (12 s timeout) with device attempts. Server creates IN_APP + PUSH attempts for the ASHA and SMS_GATEWAY attempts for recipients the phone did not already reach.
   - **Outbox** — if the server call fails, sync retries automatically (on reconnect, every 60 s, on app resume).
   - **SMS composer fallback** — opens the SMS app with the message prefilled (recorded only as ATTEMPTED).
   - **108 call** — recorded as ATTEMPTED.
7. Every attempt is recorded locally and synced; server attempts are pulled back to the device.

## Delivery status — never faked
| Status | Meaning |
|---|---|
| QUEUED | Created, not yet tried |
| ATTEMPTED | Handed to SmsManager / dialer / composer opened / send in progress |
| SENT_TO_PROVIDER | Carrier accepted all SMS parts (sent PendingIntent RESULT_OK), gateway HTTP 2xx, or FCM accepted |
| DELIVERED | **Only** with confirmation: SMS delivery report for all parts, gateway delivery webhook, or the ASHA's own app fetched the alert |
| FAILED | With `lastError` (`no_service`, `radio_off`, `invalid_number`, `sms_provider_not_configured`, `no_registered_device`, …) |

Statuses only move forward (`nextDeliveryStatus` in TS and `Status.next` in Kotlin), except a retry after FAILED.

## Without internet (Method 2)
`SosSmsService` sends via `SmsManager.sendMultipartTextMessage` with sent + delivery PendingIntents → `SmsResultReceiver`. Failures are retried after 20 s, up to 3 attempts per recipient. Only valid Indian mobiles (`+91[6-9]…`) are ever sent to.

## App in background / screen locked (Method 3)
- SMS sending runs in a **foreground service of type `shortService`** (Android 14+: ~3 min budget, no special permission; enough for 3 attempts). A high-priority "Sending emergency SMS…" notification is visible on the lock screen.
- Results are persisted in `SosStore` (SharedPreferences), so if the app is killed the results are reconciled at next launch (`reconcileNativeSos`).
- Settings offers **Open battery settings** to exempt the app from battery optimisation (we do not request `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` because of Play policy).
- Limitations (honest): the SOS must be *started* by the user with the app open (no lock-screen trigger); OEM battery managers may still kill the process; delivery reports depend on the carrier; the ASHA app receives alerts in the background only via FCM push (when configured) or the SMS sent to her phone — the in-app alert requires the ASHA app to be open/online.

## Phone switched off (Method 4) — not possible
A powered-off phone cannot transmit anything. The app states this to users ("Keep your phone charged"). **Proposed future extension:** a standalone SOS wearable (own battery, SIM/eSIM or LTE-M/NB-IoT, GNSS, physical button, pre-configured numbers) that sends its own SMS and calls a server endpoint. The data model is ready: `EmergencyEvent.source` (`APP` | `WEARABLE`), device-agnostic delivery attempts, and `triggerSos()` accepts any authenticated source. A wearable adapter would authenticate each device with a per-device secret (HMAC-signed request), map the device to a patient, and call the same service.

## SMS format (`packages/shared/src/sos.ts`)
```
MATRURAKSHA EMERGENCY SOS
Patient ID: MR-XXXXXX
Patient Name: <registered name>
Emergency: Assistance Requested
Location: 12.29581, 76.63938 (+/-15m)
Map: https://www.openstreetmap.org/?mlat=…
Time: 01-12-2026 10:00 IST
Assigned ASHA: ASHA-XXXXX
Please contact the patient immediately. If unreachable call 108.
```
No symptoms, risk level or medical history are included (unit-tested).

## Server side (`backend/src/modules/sos/service.ts`)
- `triggerSos` is idempotent on the event id (repeats merge device attempts and newer location).
- Fan-out: IN_APP (delivered when the ASHA fetches `/sos/active` or syncs), PUSH per ASHA device token (FAILED `no_registered_device` if none), SMS_GATEWAY per recipient (requires SMS consent; skipped for recipients the phone already reached).
- Retry worker every 30 s: exponential backoff 30 s → 10 min, max 5 attempts; permanent errors are not retried.
- Lifecycle: ACTIVE → ACKNOWLEDGED (ASHA; mother notified) → RESOLVED (notes) or CANCELLED (mother; ASHA notified).
- Development fallback: with `SMS_PROVIDER=none` nothing is sent and attempts are FAILED `sms_provider_not_configured` — never "sent".

## Tables
`emergency_events` and `emergency_delivery_attempts` — see [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md).
