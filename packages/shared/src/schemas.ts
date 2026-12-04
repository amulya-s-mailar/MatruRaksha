import { z } from 'zod';
import {
  ASHA_VISIT_TYPES,
  ATTEMPT_ORIGINS,
  CHECKIN_SOURCES,
  DELIVERY_CHANNELS,
  DELIVERY_STATUSES,
  EMERGENCY_TYPES,
  HOSPITAL_TYPES,
  IFA_ADHERENCE,
  INPUT_METHODS,
  LANGUAGES,
  PREGNANCY_STATUSES,
  PUSHABLE_ENTITIES,
  RECIPIENT_TYPES,
  REFERRAL_STATUSES,
  REFERRAL_URGENCY,
  REMINDER_ACTIONS,
  REMINDER_SCHEDULES,
  REMINDER_STATUSES,
  REMINDER_TYPES,
  RISK_LEVELS,
  SOS_STATUSES,
  SYMPTOM_CODES,
  VACCINES,
  VISIT_STATUSES,
} from './constants';
import { isValidIndianMobile, normalizePhone } from './phone';

/* ---------- primitives ---------- */
export const zId = z.uuid();
export const zDateTime = z.iso.datetime({ offset: true });
export const zDate = z.iso.date();
export const zTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'time_format');
export const zName = z.string().trim().min(2, 'name_too_short').max(100, 'name_too_long');
/** Indian mobile number; normalised to 10 digits. */
export const zMobile = z
  .string()
  .trim()
  .refine((v) => isValidIndianMobile(v), 'invalid_mobile')
  .transform((v) => normalizePhone(v));
/** Login accepts any 10-digit id so that synthetic demo accounts (which are deliberately not valid mobiles) can log in. */
export const zLoginPhone = z
  .string()
  .trim()
  .transform((v) => normalizePhone(v))
  .refine((v) => /^\d{10}$/.test(v), 'invalid_phone');
export const zPassword = z.string().min(8, 'password_too_short').max(128);
const optStr = (max = 500) => z.string().trim().max(max).nullish();

/* ---------- auth ---------- */
export const registerSchema = z
  .object({
    role: z.enum(['MOTHER', 'ASHA']),
    name: zName,
    phone: zMobile,
    password: zPassword,
    preferredLanguage: z.enum(LANGUAGES).default('kn'),
    village: z.string().trim().min(2, 'required').max(100),
    district: z.string().trim().min(2, 'required').max(100),
    // mother-only
    age: z.coerce.number().int().min(12, 'age_range').max(60, 'age_range').optional(),
    lmpDate: zDate.optional(),
    eddDate: zDate.optional(),
    consentDataProcessing: z.boolean().optional(),
    consentSms: z.boolean().optional(),
    // asha-only
    ashaCode: z.string().trim().max(40).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.role === 'MOTHER' && v.consentDataProcessing !== true) {
      ctx.addIssue({ code: 'custom', path: ['consentDataProcessing'], message: 'consent_required' });
    }
  });
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({ phone: zLoginPhone, password: z.string().min(1, 'required').max(128) });
export type LoginInput = z.infer<typeof loginSchema>;

/* ---------- entity payloads (client -> server; also the pulled DTO base) ---------- */
export const patientPayload = z.object({
  id: zId,
  name: zName,
  age: z.number().int().min(12).max(60).nullish(),
  phone: zLoginPhone,
  village: z.string().trim().min(1).max(100),
  district: z.string().trim().min(1).max(100),
  address: optStr(300),
  bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'UNKNOWN']).nullish(),
  preferredLanguage: z.enum(LANGUAGES).optional(),
  consentSms: z.boolean().optional(),
});

export const pregnancyPayload = z.object({
  id: zId,
  patientId: zId,
  lmpDate: zDate.nullish(),
  eddDate: zDate,
  gravida: z.number().int().min(1).max(20).nullish(),
  para: z.number().int().min(0).max(20).nullish(),
  status: z.enum(PREGNANCY_STATUSES).default('ACTIVE'),
  rchId: optStr(40),
  highRiskFactors: z.array(z.string().max(60)).max(20).default([]),
});

export const familyContactPayload = z.object({
  id: zId,
  patientId: zId,
  name: zName,
  relation: z.string().trim().min(1, 'required').max(50),
  phone: zMobile,
  isPrimary: z.boolean().default(false),
  notifyOnSos: z.boolean().default(true),
});

export const symptomEntry = z.object({
  code: z.enum(SYMPTOM_CODES),
  present: z.boolean(),
  inputMethod: z.enum(INPUT_METHODS),
});

export const observationsPayload = z.object({
  bpSystolic: z.number().int().min(50).max(260).nullish(),
  bpDiastolic: z.number().int().min(30).max(180).nullish(),
  temperatureC: z.number().min(30).max(45).nullish(),
  weightKg: z.number().min(25).max(200).nullish(),
  hbGdl: z.number().min(2).max(20).nullish(),
});
export type ObservationsInput = z.infer<typeof observationsPayload>;

export const checkinPayload = z.object({
  id: zId,
  patientId: zId,
  pregnancyId: zId.nullish(),
  source: z.enum(CHECKIN_SOURCES),
  language: z.enum(LANGUAGES),
  pregnancyWeek: z.number().int().min(0).max(45).nullish(),
  symptoms: z.array(symptomEntry).max(SYMPTOM_CODES.length),
  medicinesTaken: z.boolean().nullish(),
  checkupAttended: z.boolean().nullish(),
  observations: observationsPayload.default({}),
  voiceTranscript: optStr(2000),
  transcriptConfirmed: z.boolean().default(false),
  notes: optStr(1000),
  recordedAt: zDateTime,
});
export type CheckinInput = z.infer<typeof checkinPayload>;

export const ancVisitPayload = z.object({
  id: zId,
  patientId: zId,
  visitNumber: z.number().int().min(1).max(8),
  scheduledDate: zDate.nullish(),
  completedDate: zDate.nullish(),
  facility: optStr(150),
  status: z.enum(VISIT_STATUSES),
  notes: optStr(1000),
});

export const vaccinationPayload = z.object({
  id: zId,
  patientId: zId,
  vaccine: z.enum(VACCINES),
  dueDate: zDate.nullish(),
  givenDate: zDate.nullish(),
  status: z.enum(VISIT_STATUSES),
  notes: optStr(500),
});

export const pmsmaVisitPayload = z.object({
  id: zId,
  patientId: zId,
  scheduledDate: zDate,
  attendedDate: zDate.nullish(),
  facility: optStr(150),
  status: z.enum(VISIT_STATUSES),
  findings: optStr(1000),
});

export const reminderPayload = z.object({
  id: zId,
  patientId: zId,
  type: z.enum(REMINDER_TYPES),
  title: z.string().trim().min(1, 'required').max(120),
  notes: optStr(500),
  scheduleType: z.enum(REMINDER_SCHEDULES),
  timeOfDay: zTime,
  startDate: zDate,
  endDate: zDate.nullish(),
  nextDueAt: zDateTime,
  status: z.enum(REMINDER_STATUSES),
  snoozedUntil: zDateTime.nullish(),
  lastCompletedAt: zDateTime.nullish(),
});

export const reminderLogPayload = z.object({
  id: zId,
  reminderId: zId,
  patientId: zId,
  action: z.enum(REMINDER_ACTIONS),
  at: zDateTime,
});

export const ashaVisitPayload = z.object({
  id: zId,
  patientId: zId,
  visitDate: zDateTime,
  visitType: z.enum(ASHA_VISIT_TYPES),
  observations: optStr(2000),
  bpSystolic: z.number().int().min(50).max(260).nullish(),
  bpDiastolic: z.number().int().min(30).max(180).nullish(),
  weightKg: z.number().min(25).max(200).nullish(),
  hbGdl: z.number().min(2).max(20).nullish(),
  ifaTabletsGiven: z.number().int().min(0).max(400).nullish(),
  ifaAdherence: z.enum(IFA_ADHERENCE).default('UNKNOWN'),
  nextVisitDate: zDate.nullish(),
  riskLevel: z.enum(RISK_LEVELS).nullish(),
});

export const referralPayload = z.object({
  id: zId,
  patientId: zId,
  hospitalId: zId.nullish(),
  reason: z.string().trim().min(2, 'required').max(500),
  urgency: z.enum(REFERRAL_URGENCY),
  status: z.enum(REFERRAL_STATUSES),
  referredAt: zDateTime,
  outcome: optStr(1000),
});

export const emergencyEventPayload = z.object({
  id: zId,
  patientId: zId,
  emergencyType: z.enum(EMERGENCY_TYPES).default('GENERAL'),
  latitude: z.number().min(-90).max(90).nullish(),
  longitude: z.number().min(-180).max(180).nullish(),
  locationAccuracy: z.number().min(0).max(100000).nullish(),
  locationAt: zDateTime.nullish(),
  triggeredAt: zDateTime,
  status: z.enum(SOS_STATUSES),
  internetAvailable: z.boolean(),
  resolvedAt: zDateTime.nullish(),
  resolutionNotes: optStr(1000),
  cancelledReason: optStr(300),
});
export type EmergencyEventInput = z.infer<typeof emergencyEventPayload>;

export const deliveryAttemptPayload = z.object({
  id: zId,
  emergencyEventId: zId,
  channel: z.enum(DELIVERY_CHANNELS),
  recipientType: z.enum(RECIPIENT_TYPES),
  recipientRef: optStr(64),
  recipientPhoneMasked: optStr(20),
  status: z.enum(DELIVERY_STATUSES),
  attemptCount: z.number().int().min(0).max(100),
  lastError: optStr(300),
  providerMessageId: optStr(120),
  origin: z.enum(ATTEMPT_ORIGINS).default('DEVICE'),
});
export type DeliveryAttemptInput = z.infer<typeof deliveryAttemptPayload>;

export const messagePayload = z.object({
  id: zId,
  patientId: zId,
  body: z.string().trim().min(1, 'required').max(1000),
  sentAt: zDateTime,
});

export const notificationReadPayload = z.object({
  id: zId,
  readAt: zDateTime,
});

export const ENTITY_SCHEMAS = {
  patient: patientPayload,
  pregnancy: pregnancyPayload,
  familyContact: familyContactPayload,
  checkin: checkinPayload,
  ancVisit: ancVisitPayload,
  vaccination: vaccinationPayload,
  pmsmaVisit: pmsmaVisitPayload,
  reminder: reminderPayload,
  reminderLog: reminderLogPayload,
  ashaVisit: ashaVisitPayload,
  referral: referralPayload,
  emergencyEvent: emergencyEventPayload,
  emergencyDeliveryAttempt: deliveryAttemptPayload,
  message: messagePayload,
  notification: notificationReadPayload,
} as const;

/* ---------- sync ---------- */
export const syncOpSchema = z.object({
  opId: zId,
  entity: z.enum(PUSHABLE_ENTITIES),
  op: z.enum(['upsert', 'delete']),
  entityId: zId,
  /** server updatedAt of the version this edit was based on; null for new records */
  baseUpdatedAt: zDateTime.nullish(),
  payload: z.record(z.string(), z.unknown()),
  clientCreatedAt: zDateTime,
});
export type SyncOp = z.infer<typeof syncOpSchema>;

export const syncPushSchema = z.object({
  deviceId: z.string().min(4).max(80),
  ops: z.array(syncOpSchema).min(1).max(200),
});

export const sosTriggerSchema = z.object({
  event: emergencyEventPayload,
  deviceAttempts: z.array(deliveryAttemptPayload).max(50).default([]),
});

export const sosResolveSchema = z.object({
  status: z.enum(['RESOLVED', 'CANCELLED']).default('RESOLVED'),
  resolutionNotes: z.string().trim().max(1000).optional(),
});

/* ---------- admin ---------- */
export const hospitalSchema = z.object({
  name: z.string().trim().min(2).max(150),
  type: z.enum(HOSPITAL_TYPES),
  address: z.string().trim().max(300).default(''),
  village: optStr(100),
  district: z.string().trim().min(2).max(100),
  phone: z.string().trim().max(20).nullish(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  has24x7: z.boolean().default(false),
  hasBloodBank: z.boolean().default(false),
  hasCEmONC: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

export const createAshaSchema = z.object({
  name: zName,
  phone: zMobile,
  password: zPassword,
  ashaCode: z.string().trim().min(2).max(40),
  village: z.string().trim().min(2).max(100),
  district: z.string().trim().min(2).max(100),
  subCentre: optStr(100),
  phc: optStr(100),
});

export const assignPatientSchema = z.object({ ashaId: zId.nullable() });
export const userStatusSchema = z.object({ status: z.enum(['ACTIVE', 'DISABLED']) });
