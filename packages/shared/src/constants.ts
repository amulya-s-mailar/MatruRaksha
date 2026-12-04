/**
 * Shared enumerations used by the backend, the web/mobile client and tests.
 * Stored as plain strings in SQLite so the schema stays portable to PostgreSQL.
 */
export const ROLES = ['MOTHER', 'ASHA', 'ADMIN'] as const;
export type Role = (typeof ROLES)[number];

export const USER_STATUSES = ['ACTIVE', 'PENDING', 'DISABLED'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const LANGUAGES = ['kn', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

export const RISK_LEVELS = ['GREEN', 'YELLOW', 'RED'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

/** Danger-sign / symptom codes captured in a check-in. */
export const SYMPTOM_CODES = [
  'VAGINAL_BLEEDING',
  'CONVULSIONS',
  'SEVERE_HEADACHE',
  'BLURRED_VISION',
  'DIFFICULTY_BREATHING',
  'SEVERE_ABDOMINAL_PAIN',
  'REDUCED_FETAL_MOVEMENT',
  'WATER_BREAKING',
  'FEVER',
  'SWELLING_FACE_HANDS',
  'HEADACHE',
] as const;
export type SymptomCode = (typeof SYMPTOM_CODES)[number];

export const INPUT_METHODS = ['PICTURE', 'VOICE', 'TEXT', 'ASHA'] as const;
export type InputMethod = (typeof INPUT_METHODS)[number];

export const OBSERVATION_TYPES = ['BP_SYSTOLIC', 'BP_DIASTOLIC', 'TEMPERATURE_C', 'WEIGHT_KG', 'HB_G_DL'] as const;
export type ObservationType = (typeof OBSERVATION_TYPES)[number];

export const ESCALATION_STATUSES = ['NOT_REQUIRED', 'PENDING', 'NOTIFIED', 'ACKNOWLEDGED'] as const;
export type EscalationStatus = (typeof ESCALATION_STATUSES)[number];

export const CHECKIN_SOURCES = ['MOTHER_APP', 'ASHA_VISIT'] as const;
export type CheckinSource = (typeof CHECKIN_SOURCES)[number];

export const SOS_STATUSES = ['ACTIVE', 'ACKNOWLEDGED', 'RESOLVED', 'CANCELLED'] as const;
export type SosStatus = (typeof SOS_STATUSES)[number];

export const EMERGENCY_TYPES = ['GENERAL', 'BLEEDING', 'CONVULSIONS', 'LABOUR', 'BREATHING', 'OTHER'] as const;
export type EmergencyType = (typeof EMERGENCY_TYPES)[number];

/**
 * Delivery status of a single notification attempt.
 * DELIVERED is only ever set when the channel confirmed receipt
 * (SMS delivery report, ASHA device fetched the alert, provider receipt).
 */
export const DELIVERY_STATUSES = ['QUEUED', 'ATTEMPTED', 'SENT_TO_PROVIDER', 'DELIVERED', 'FAILED'] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export const DELIVERY_CHANNELS = ['IN_APP', 'PUSH', 'SMS_GATEWAY', 'SMS_DEVICE', 'SMS_COMPOSER', 'CALL_108'] as const;
export type DeliveryChannel = (typeof DELIVERY_CHANNELS)[number];

export const RECIPIENT_TYPES = ['ASHA', 'FAMILY', 'EMERGENCY_SERVICE'] as const;
export type RecipientType = (typeof RECIPIENT_TYPES)[number];

export const ATTEMPT_ORIGINS = ['DEVICE', 'SERVER'] as const;
export type AttemptOrigin = (typeof ATTEMPT_ORIGINS)[number];

export const REMINDER_TYPES = ['IFA', 'CALCIUM', 'MEDICINE', 'ANC', 'VACCINATION', 'PMSMA', 'ASHA_VISIT', 'FOLLOW_UP'] as const;
export type ReminderType = (typeof REMINDER_TYPES)[number];

export const REMINDER_SCHEDULES = ['ONCE', 'DAILY', 'WEEKLY'] as const;
export type ReminderSchedule = (typeof REMINDER_SCHEDULES)[number];

export const REMINDER_STATUSES = ['ACTIVE', 'PAUSED', 'COMPLETED'] as const;
export type ReminderStatus = (typeof REMINDER_STATUSES)[number];

export const REMINDER_ACTIONS = ['DONE', 'SNOOZED', 'SKIPPED'] as const;
export type ReminderAction = (typeof REMINDER_ACTIONS)[number];

export const VISIT_STATUSES = ['SCHEDULED', 'COMPLETED', 'MISSED', 'CANCELLED'] as const;
export type VisitStatus = (typeof VISIT_STATUSES)[number];

/** Tetanus-diphtheria (Td) schedule used in Indian ANC. */
export const VACCINES = ['TD1', 'TD2', 'TD_BOOSTER'] as const;
export type Vaccine = (typeof VACCINES)[number];

export const ASHA_VISIT_TYPES = ['HOME', 'FOLLOW_UP', 'ANC_ACCOMPANY', 'POSTNATAL', 'EMERGENCY'] as const;
export type AshaVisitType = (typeof ASHA_VISIT_TYPES)[number];

export const IFA_ADHERENCE = ['GOOD', 'PARTIAL', 'POOR', 'UNKNOWN'] as const;
export type IfaAdherence = (typeof IFA_ADHERENCE)[number];

export const REFERRAL_URGENCY = ['ROUTINE', 'URGENT', 'EMERGENCY'] as const;
export type ReferralUrgency = (typeof REFERRAL_URGENCY)[number];

export const REFERRAL_STATUSES = ['CREATED', 'SENT', 'ARRIVED', 'COMPLETED', 'CANCELLED'] as const;
export type ReferralStatus = (typeof REFERRAL_STATUSES)[number];

export const HOSPITAL_TYPES = ['SUB_CENTRE', 'PHC', 'CHC', 'TALUK_HOSPITAL', 'DISTRICT_HOSPITAL', 'MEDICAL_COLLEGE', 'PRIVATE'] as const;
export type HospitalType = (typeof HOSPITAL_TYPES)[number];

export const PREGNANCY_STATUSES = ['ACTIVE', 'DELIVERED', 'ENDED'] as const;
export type PregnancyStatus = (typeof PREGNANCY_STATUSES)[number];

/** Entities that clients may push through the offline outbox. */
export const PUSHABLE_ENTITIES = [
  'patient',
  'pregnancy',
  'familyContact',
  'checkin',
  'ancVisit',
  'vaccination',
  'pmsmaVisit',
  'reminder',
  'reminderLog',
  'ashaVisit',
  'referral',
  'emergencyEvent',
  'emergencyDeliveryAttempt',
  'message',
  'notification',
] as const;
export type PushableEntity = (typeof PUSHABLE_ENTITIES)[number];

/** Entities a client receives on pull (pushable + read-only reference data). */
export const PULLABLE_ENTITIES = [...PUSHABLE_ENTITIES, 'ashaWorker', 'hospital'] as const;
export type PullableEntity = (typeof PULLABLE_ENTITIES)[number];

export const SYNC_RESULT_STATUSES = ['APPLIED', 'DUPLICATE', 'CONFLICT', 'REJECTED'] as const;
export type SyncResultStatus = (typeof SYNC_RESULT_STATUSES)[number];

export const CONSENT_VERSION = '2026-12-v1';
export const EMERGENCY_NUMBER = '108';
/** National maternal/child health helpline numbers are deliberately NOT hardcoded beyond 108. */
