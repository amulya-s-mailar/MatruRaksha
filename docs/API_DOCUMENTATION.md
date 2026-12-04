# API Documentation

Base URL: `http://<host>:4000/api`. JSON in/out. Auth: `Authorization: Bearer <JWT>` (all routes except register/login/SMS webhook).
Errors: `{ "error": { "code": "…", "message": "…", "details"?: … } }`. Validation errors → `400 VALIDATION_ERROR` with `details: [{path, message}]`.
Records outside the caller's scope return **404** (not 403) to avoid revealing that they exist.

Roles: **M** = MOTHER (own record only), **A** = ASHA (assigned patients only), **AD** = ADMIN.

## Auth
| Method | Path | Roles | Notes |
|---|---|---|---|
| POST | /auth/register | public | `{role: MOTHER|ASHA, name, phone, password, village, district, preferredLanguage, age?, lmpDate?, eddDate?, consentDataProcessing (MOTHER: required true), consentSms?, ashaCode?}`. ASHA accounts are `PENDING` until approved. Rate-limited. |
| POST | /auth/login | public | `{phone, password}` → `{token, expiresAt, user}`. 403 `ACCOUNT_PENDING` / `ACCOUNT_DISABLED`. Rate-limited. |
| POST | /auth/logout | any | Revokes the session. |
| GET | /auth/me | any | Current user. |

## Patients
| GET | /patients?search&risk&village&ashaId&limit | M A AD | Scoped list. |
| POST | /patients | A AD | Field registration (no login account). `consentDataProcessing: true` required. |
| GET | /patients/:id | M A AD | Profile, pregnancies, family contacts, ASHA, latest risk. Audited (`PATIENT_VIEW`). |
| PUT | /patients/:id | M A AD | Update profile (phone is admin-only). |

## Check-ins & risk
| POST | /checkins | M A | Check-in payload (client UUID). Idempotent: repeat → 200 `duplicate: true`. Server re-runs risk engine, stores symptoms/observations/assessment, escalates YELLOW/RED to ASHA. |
| GET | /checkins/:patientId | M A AD | Latest. |
| GET | /checkins/:patientId/history?limit | M A AD | |
| POST | /risk/assess | any | Stateless assessment `{symptoms, observations, medicinesTaken, checkupAttended}`. |
| GET | /risk/ruleset | any | Active rule set (clients cache it). |
| GET | /risk/:patientId | M A AD | Latest + history. |

## ASHA
| GET | /asha/patients | A | |
| POST | /asha/visits | A | ASHA visit record. |
| GET | /asha/dashboard | A | Risk counts, active SOS, due visits, recent RED. |

## SOS
| POST | /sos/trigger | M A | `{event, deviceAttempts[]}`. Idempotent on `event.id` (merges attempts/location). Creates IN_APP/PUSH/SMS_GATEWAY attempts. 201 new / 200 existing. |
| GET | /sos/active | M A AD | Active & acknowledged. When the assigned ASHA calls this, her IN_APP attempts become **DELIVERED**. |
| GET | /sos/history?limit&patientId | M A AD | |
| GET | /sos/:id | M A AD | Event + all delivery attempts. |
| POST | /sos/:id/acknowledge | A AD | Notifies the mother. |
| POST | /sos/:id/resolve | M A AD | `{status: RESOLVED|CANCELLED, resolutionNotes?}` — mothers may only cancel. |
| POST | /sos/provider/sms-receipt | webhook | Header `x-webhook-secret`. `{id, delivered, error?}` → marks SMS_GATEWAY attempt DELIVERED/FAILED. |

Delivery statuses: `QUEUED → ATTEMPTED → SENT_TO_PROVIDER → DELIVERED`, or `FAILED` (with `lastError`, `nextRetryAt`). Statuses never move backwards.

## Reminders
| POST | /reminders | M A | |
| GET | /reminders?patientId | M A | |
| PUT | /reminders/:id | M A | |

## Sync
| POST | /sync/push | M A AD | `{deviceId, ops: [{opId, entity, op: upsert|delete, entityId, baseUpdatedAt, payload, clientCreatedAt}]}` (≤200) → `{results: [{opId, status: APPLIED|DUPLICATE|CONFLICT|REJECTED, serverRecord?, error?}]}` |
| GET | /sync/pull?since=ISO | M A AD | `{serverTime, records: {patient[], pregnancy[], familyContact[], checkin[], ancVisit[], vaccination[], pmsmaVisit[], reminder[], reminderLog[], ashaVisit[], referral[], emergencyEvent[], emergencyDeliveryAttempt[], message[], notification[], ashaWorker[], hospital[]}}` |

Pushable entities: patient, pregnancy, familyContact, checkin, ancVisit*, vaccination*, pmsmaVisit*, reminder, reminderLog, ashaVisit*, referral*, emergencyEvent, emergencyDeliveryAttempt, message, notification (read receipt). *ASHA only.

## Hospitals, notifications, messages
| GET | /hospitals?district | any | |
| GET | /hospitals/nearby?lat&lng&limit | any | Haversine-sorted. |
| POST/PUT | /hospitals, /hospitals/:id | AD | |
| GET | /notifications?limit | any | Own only. |
| POST | /notifications/:id/read, /notifications/read-all | any | |
| POST/DELETE | /notifications/device-token | any | `{token, platform}` FCM registration. |
| GET | /messages/:patientId | M A | |
| POST | /messages | M A | `{id, patientId, body, sentAt}` |

## Admin (AD)
| GET | /admin/stats?district | Totals + village table (computed from records). |
| PUT | /admin/patients/:id/assign | `{ashaId | null}` — notifies ASHA. |
| GET/POST | /admin/asha | List / create ASHA (active). |
| GET | /admin/users?role&status | Phones masked. |
| PUT | /admin/users/:id/status | `{status: ACTIVE|DISABLED}` — approve/disable; disabling revokes sessions. |
| GET | /admin/audit-logs?limit&action | |
| GET/PUT | /admin/settings/ruleset | Validated; audited. |
| GET | /admin/settings/providers | SMS/push configuration status. |
| GET | /admin/reports/:type | `patients|sos|risk` CSV (no names/phones; formula-injection safe). |

`GET /health` (no auth) → `{status, db}`.
