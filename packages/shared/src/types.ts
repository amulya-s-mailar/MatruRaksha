import type { z } from 'zod';
import type {
  DeliveryStatus,
  EscalationStatus,
  HospitalType,
  Language,
  PullableEntity,
  RiskLevel,
  Role,
  SyncResultStatus,
  UserStatus,
} from './constants';
import type {
  ancVisitPayload,
  ashaVisitPayload,
  checkinPayload,
  deliveryAttemptPayload,
  emergencyEventPayload,
  familyContactPayload,
  messagePayload,
  patientPayload,
  pmsmaVisitPayload,
  pregnancyPayload,
  referralPayload,
  reminderLogPayload,
  reminderPayload,
  vaccinationPayload,
} from './schemas';

/** Every synced record carries server timestamps. */
export interface ServerMeta {
  updatedAt: string;
  createdAt: string;
  deletedAt?: string | null;
}

export interface AuthUser {
  id: string;
  name: string;
  phone: string;
  role: Role;
  status: UserStatus;
  preferredLanguage: Language;
  patientId: string | null;
  ashaWorkerId: string | null;
}

export interface AuthResponse {
  token: string;
  expiresAt: string;
  user: AuthUser;
}

export type PatientDto = z.infer<typeof patientPayload> &
  ServerMeta & {
    patientCode: string;
    assignedAshaId: string | null;
    consentDataProcessing: boolean;
    consentGivenAt: string | null;
    latestRiskLevel: RiskLevel | null;
  };

export type PregnancyDto = z.infer<typeof pregnancyPayload> & ServerMeta;
export type FamilyContactDto = z.infer<typeof familyContactPayload> & ServerMeta;

export interface RiskAssessmentDto {
  id: string;
  level: RiskLevel;
  detectedSigns: Array<{ code: string; level: RiskLevel; value?: number | string }>;
  reasons: string[];
  recommendedAction: string;
  ruleSetVersion: string;
  escalationStatus: EscalationStatus;
  assessedAt: string;
}

export type CheckinDto = z.infer<typeof checkinPayload> &
  ServerMeta & {
    submittedById: string;
    risk: RiskAssessmentDto | null;
  };

export type AncVisitDto = z.infer<typeof ancVisitPayload> & ServerMeta;
export type VaccinationDto = z.infer<typeof vaccinationPayload> & ServerMeta;
export type PmsmaVisitDto = z.infer<typeof pmsmaVisitPayload> & ServerMeta;
export type ReminderDto = z.infer<typeof reminderPayload> & ServerMeta;
export type ReminderLogDto = z.infer<typeof reminderLogPayload> & ServerMeta;
export type AshaVisitDto = z.infer<typeof ashaVisitPayload> & ServerMeta & { ashaId: string };
export type ReferralDto = z.infer<typeof referralPayload> & ServerMeta & { ashaId: string | null };
export type EmergencyEventDto = z.infer<typeof emergencyEventPayload> &
  ServerMeta & {
    assignedAshaId: string | null;
    smsStatus: DeliveryStatus | 'NONE';
    pushStatus: DeliveryStatus | 'NONE';
    acknowledgedAt: string | null;
  };
export type DeliveryAttemptDto = z.infer<typeof deliveryAttemptPayload> & ServerMeta;
export type MessageDto = z.infer<typeof messagePayload> & ServerMeta & { senderId: string; senderRole: Role; senderName: string };

export interface NotificationDto extends ServerMeta {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  readAt: string | null;
}

export interface AshaWorkerDto extends ServerMeta {
  id: string;
  userId: string;
  name: string;
  phone: string;
  ashaCode: string;
  village: string;
  district: string;
  subCentre: string | null;
  phc: string | null;
}

export interface HospitalDto extends ServerMeta {
  id: string;
  name: string;
  type: HospitalType;
  address: string;
  village: string | null;
  district: string;
  phone: string | null;
  latitude: number;
  longitude: number;
  has24x7: boolean;
  hasBloodBank: boolean;
  hasCEmONC: boolean;
  isActive: boolean;
}

export interface EntityDtoMap {
  patient: PatientDto;
  pregnancy: PregnancyDto;
  familyContact: FamilyContactDto;
  checkin: CheckinDto;
  ancVisit: AncVisitDto;
  vaccination: VaccinationDto;
  pmsmaVisit: PmsmaVisitDto;
  reminder: ReminderDto;
  reminderLog: ReminderLogDto;
  ashaVisit: AshaVisitDto;
  referral: ReferralDto;
  emergencyEvent: EmergencyEventDto;
  emergencyDeliveryAttempt: DeliveryAttemptDto;
  message: MessageDto;
  notification: NotificationDto;
  ashaWorker: AshaWorkerDto;
  hospital: HospitalDto;
}

export interface SyncOpResult {
  opId: string;
  entity: string;
  entityId: string;
  status: SyncResultStatus;
  error?: string;
  /** Current server version (present for APPLIED, DUPLICATE and CONFLICT). */
  serverRecord?: { id?: string; updatedAt?: string };
}

export interface SyncPushResponse {
  serverTime: string;
  results: SyncOpResult[];
}

export interface SyncPullResponse {
  serverTime: string;
  records: Partial<{ [K in PullableEntity]: Array<EntityDtoMap[K]> }>;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}
