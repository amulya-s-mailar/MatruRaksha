# Database Schema

Source of truth: `backend/prisma/schema.prisma`; migrations in `backend/prisma/migrations/`; seed: `backend/prisma/seed.ts` (synthetic only).

## Server (SQLite via Prisma; PostgreSQL-ready)
| Model | Purpose / key fields | Keys & indexes |
|---|---|---|
| User | phone (login), passwordHash (bcrypt-12), role, status, preferredLanguage | `phone` unique; (role,status) |
| Session | JWT session; expiresAt, revokedAt | userId |
| DeviceToken | FCM token per device | token unique |
| ASHAWorker | ashaCode, village, district, subCentre, phc | userId unique, ashaCode unique |
| Patient | patientCode `MR-XXXXXX`, demographics, assignedAshaId, consent fields (+version, time), latestRiskLevel, deletedAt | userId unique, patientCode unique; assignedAshaId; (district,village); updatedAt |
| FamilyContact | name, relation, phone, isPrimary, notifyOnSos | patientId |
| Pregnancy | lmpDate, eddDate (YYYY-MM-DD), gravida, para, status, rchId, highRiskFactors(JSON) | (patientId,status) |
| HealthCheckin | client UUID, source, language, week, adherence answers, voiceTranscript, transcriptConfirmed, recordedAt | (patientId,recordedAt) |
| SymptomReport | code, present, inputMethod | (checkinId,code) unique |
| HealthObservation | type (BP_SYSTOLIC…), value, unit | (patientId,type,recordedAt) |
| RiskAssessment | level, detectedSigns, reasons, followUps, recommendedAction, ruleSetVersion, escalationStatus, assessedAt | checkinId unique; (level,assessedAt) |
| ANCVisit / Vaccination / PMSMAVisit | schedule & completion | patientId |
| MedicineReminder | type, schedule, timeOfDay, nextDueAt, status, snoozedUntil | (patientId,status) |
| ReminderLog | DONE/SNOOZED/SKIPPED — IFA adherence | (patientId,at) |
| ASHAVisit | observations, vitals, IFA given/adherence, nextVisitDate | (patientId,visitDate), (ashaId,nextVisitDate) |
| Hospital | type, location, capabilities (24×7, blood bank, CEmONC) | district |
| Referral | hospitalId, reason, urgency, status, outcome | patientId |
| **EmergencyEvent** | id (device UUID), patient_id, emergency_type, latitude, longitude, location_accuracy, triggered_at, status, internet_available, sms_status, push_status, assigned_asha_id, acknowledged_at, resolved_at, resolution_notes, cancelled_reason, received_at, created_at, updated_at | (status,triggeredAt), (assignedAshaId,status) |
| **EmergencyDeliveryAttempt** | channel, recipientType, recipientRef, recipientPhoneMasked, status (QUEUED/ATTEMPTED/SENT_TO_PROVIDER/DELIVERED/FAILED), attemptCount, lastError, providerMessageId, origin (DEVICE/SERVER), nextRetryAt | emergencyEventId; (status,nextRetryAt) |
| Notification | localized title/body (no medical detail), data, readAt | (userId,createdAt) |
| Message | mother ↔ ASHA thread per patient | (patientId,sentAt) |
| SyncQueue | every pushed op: idempotency + preserved conflicting payloads | id = opId; status; (entity,entityId) |
| AuditLog | actor, action, entity, entityId, ip, metadata (no medical data) | createdAt; (actorId,createdAt) |
| SystemSetting | e.g. `risk.ruleset` (JSON) | key |

All patient-owned tables cascade on patient delete; mutable records use soft delete (`deletedAt`) so deletions sync.

## Device (local SQLite)
`apps/web/src/lib/db/schema.ts`
- `records(entity, id, patient_id, parent_id, data JSON, sort_at, sync_status[pending|synced|conflict|rejected], server_updated_at, conflict_data, sync_error, deleted, created_at, local_updated_at)` PK (entity,id)
- `outbox(op_id, entity, entity_id, op, payload, base_updated_at, created_at, attempts, last_error, status, next_attempt_at)`
- `kv(key, value)` — session, settings, sync cursor, cached rule set, offline login verifier
- `audio(id, owner_id, question, mime, data_base64)` — voice recordings, never synced

## Migrating to PostgreSQL
Change `provider = "postgresql"` and `DATABASE_URL`, run `prisma migrate dev --name postgres` to generate a fresh baseline. No frontend changes.
