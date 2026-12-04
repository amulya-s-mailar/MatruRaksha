import type {
  ANCVisit,
  ASHAVisit,
  ASHAWorker,
  EmergencyDeliveryAttempt,
  EmergencyEvent,
  FamilyContact,
  HealthCheckin,
  HealthObservation,
  Hospital,
  MedicineReminder,
  Message,
  Notification,
  Patient,
  PMSMAVisit,
  Pregnancy,
  Referral,
  ReminderLog,
  RiskAssessment,
  SymptomReport,
  User,
  Vaccination,
} from '@prisma/client';
import type {
  AncVisitDto,
  AshaVisitDto,
  AshaWorkerDto,
  CheckinDto,
  DeliveryAttemptDto,
  EmergencyEventDto,
  FamilyContactDto,
  HospitalDto,
  MessageDto,
  NotificationDto,
  PatientDto,
  PmsmaVisitDto,
  PregnancyDto,
  ReferralDto,
  ReminderDto,
  ReminderLogDto,
  RiskAssessmentDto,
  VaccinationDto,
} from '@matruraksha/shared';
import { iso, parseJson } from '../utils/json';

/* eslint-disable @typescript-eslint/no-explicit-any */
const meta = (r: { createdAt: Date; updatedAt: Date; deletedAt?: Date | null }) => ({
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
  deletedAt: iso(r.deletedAt ?? null),
});

export const toPatientDto = (p: Patient): PatientDto => ({
  id: p.id,
  patientCode: p.patientCode,
  name: p.name,
  age: p.age,
  phone: p.phone,
  village: p.village,
  district: p.district,
  address: p.address,
  bloodGroup: p.bloodGroup as PatientDto['bloodGroup'],
  assignedAshaId: p.assignedAshaId,
  consentDataProcessing: p.consentDataProcessing,
  consentSms: p.consentSms,
  consentGivenAt: iso(p.consentGivenAt),
  latestRiskLevel: (p.latestRiskLevel as PatientDto['latestRiskLevel']) ?? null,
  ...meta(p),
});

export const toPregnancyDto = (p: Pregnancy): PregnancyDto => ({
  id: p.id,
  patientId: p.patientId,
  lmpDate: p.lmpDate,
  eddDate: p.eddDate,
  gravida: p.gravida,
  para: p.para,
  status: p.status as PregnancyDto['status'],
  rchId: p.rchId,
  highRiskFactors: parseJson<string[]>(p.highRiskFactors, []),
  ...meta(p),
});

export const toFamilyContactDto = (c: FamilyContact): FamilyContactDto => ({
  id: c.id,
  patientId: c.patientId,
  name: c.name,
  relation: c.relation,
  phone: c.phone,
  isPrimary: c.isPrimary,
  notifyOnSos: c.notifyOnSos,
  ...meta(c),
});

export const toRiskDto = (r: RiskAssessment): RiskAssessmentDto => ({
  id: r.id,
  level: r.level as RiskAssessmentDto['level'],
  detectedSigns: parseJson(r.detectedSigns, []),
  reasons: parseJson<string[]>(r.reasons, []),
  recommendedAction: r.recommendedAction,
  ruleSetVersion: r.ruleSetVersion,
  escalationStatus: r.escalationStatus as RiskAssessmentDto['escalationStatus'],
  assessedAt: r.assessedAt.toISOString(),
});

type CheckinFull = HealthCheckin & {
  symptoms: SymptomReport[];
  observations: HealthObservation[];
  riskAssessment: RiskAssessment | null;
};

const OBS_FIELD: Record<string, 'bpSystolic' | 'bpDiastolic' | 'temperatureC' | 'weightKg' | 'hbGdl'> = {
  BP_SYSTOLIC: 'bpSystolic',
  BP_DIASTOLIC: 'bpDiastolic',
  TEMPERATURE_C: 'temperatureC',
  WEIGHT_KG: 'weightKg',
  HB_G_DL: 'hbGdl',
};

export const toCheckinDto = (c: CheckinFull): CheckinDto => {
  const observations: CheckinDto['observations'] = {};
  for (const o of c.observations) {
    const f = OBS_FIELD[o.type];
    if (f) observations[f] = o.value;
  }
  return {
    id: c.id,
    patientId: c.patientId,
    pregnancyId: c.pregnancyId,
    source: c.source as CheckinDto['source'],
    language: c.language as CheckinDto['language'],
    pregnancyWeek: c.pregnancyWeek,
    symptoms: c.symptoms.map((s) => ({ code: s.code as any, present: s.present, inputMethod: s.inputMethod as any })),
    medicinesTaken: c.medicinesTaken,
    checkupAttended: c.checkupAttended,
    observations,
    voiceTranscript: c.voiceTranscript,
    transcriptConfirmed: c.transcriptConfirmed,
    notes: c.notes,
    recordedAt: c.recordedAt.toISOString(),
    submittedById: c.submittedById,
    risk: c.riskAssessment ? toRiskDto(c.riskAssessment) : null,
    ...meta(c),
  };
};

export const checkinInclude = { symptoms: true, observations: true, riskAssessment: true } as const;

export const toAncDto = (v: ANCVisit): AncVisitDto => ({
  id: v.id,
  patientId: v.patientId,
  visitNumber: v.visitNumber,
  scheduledDate: v.scheduledDate,
  completedDate: v.completedDate,
  facility: v.facility,
  status: v.status as any,
  notes: v.notes,
  ...meta(v),
});

export const toVaccinationDto = (v: Vaccination): VaccinationDto => ({
  id: v.id,
  patientId: v.patientId,
  vaccine: v.vaccine as any,
  dueDate: v.dueDate,
  givenDate: v.givenDate,
  status: v.status as any,
  notes: v.notes,
  ...meta(v),
});

export const toPmsmaDto = (v: PMSMAVisit): PmsmaVisitDto => ({
  id: v.id,
  patientId: v.patientId,
  scheduledDate: v.scheduledDate,
  attendedDate: v.attendedDate,
  facility: v.facility,
  status: v.status as any,
  findings: v.findings,
  ...meta(v),
});

export const toReminderDto = (r: MedicineReminder): ReminderDto => ({
  id: r.id,
  patientId: r.patientId,
  type: r.type as any,
  title: r.title,
  notes: r.notes,
  scheduleType: r.scheduleType as any,
  timeOfDay: r.timeOfDay,
  startDate: r.startDate,
  endDate: r.endDate,
  nextDueAt: r.nextDueAt.toISOString(),
  status: r.status as any,
  snoozedUntil: iso(r.snoozedUntil),
  lastCompletedAt: iso(r.lastCompletedAt),
  ...meta(r),
});

export const toReminderLogDto = (l: ReminderLog): ReminderLogDto => ({
  id: l.id,
  reminderId: l.reminderId,
  patientId: l.patientId,
  action: l.action as any,
  at: l.at.toISOString(),
  ...meta(l),
});

export const toAshaVisitDto = (v: ASHAVisit): AshaVisitDto => ({
  id: v.id,
  patientId: v.patientId,
  ashaId: v.ashaId,
  visitDate: v.visitDate.toISOString(),
  visitType: v.visitType as any,
  observations: v.observations,
  bpSystolic: v.bpSystolic,
  bpDiastolic: v.bpDiastolic,
  weightKg: v.weightKg,
  hbGdl: v.hbGdl,
  ifaTabletsGiven: v.ifaTabletsGiven,
  ifaAdherence: v.ifaAdherence as any,
  nextVisitDate: v.nextVisitDate,
  riskLevel: v.riskLevel as any,
  ...meta(v),
});

export const toReferralDto = (r: Referral): ReferralDto => ({
  id: r.id,
  patientId: r.patientId,
  ashaId: r.ashaId,
  hospitalId: r.hospitalId,
  reason: r.reason,
  urgency: r.urgency as any,
  status: r.status as any,
  referredAt: r.referredAt.toISOString(),
  outcome: r.outcome,
  ...meta(r),
});

export const toEmergencyDto = (e: EmergencyEvent): EmergencyEventDto => ({
  id: e.id,
  patientId: e.patientId,
  emergencyType: e.emergencyType as any,
  latitude: e.latitude,
  longitude: e.longitude,
  locationAccuracy: e.locationAccuracy,
  locationAt: iso(e.locationAt),
  triggeredAt: e.triggeredAt.toISOString(),
  status: e.status as any,
  internetAvailable: e.internetAvailable,
  smsStatus: e.smsStatus as any,
  pushStatus: e.pushStatus as any,
  assignedAshaId: e.assignedAshaId,
  acknowledgedAt: iso(e.acknowledgedAt),
  resolvedAt: iso(e.resolvedAt),
  resolutionNotes: e.resolutionNotes,
  cancelledReason: e.cancelledReason,
  ...meta(e),
});

export const toAttemptDto = (a: EmergencyDeliveryAttempt): DeliveryAttemptDto => ({
  id: a.id,
  emergencyEventId: a.emergencyEventId,
  channel: a.channel as any,
  recipientType: a.recipientType as any,
  recipientRef: a.recipientRef,
  recipientPhoneMasked: a.recipientPhoneMasked,
  status: a.status as any,
  attemptCount: a.attemptCount,
  lastError: a.lastError,
  providerMessageId: a.providerMessageId,
  origin: a.origin as any,
  ...meta(a),
});

export const toMessageDto = (m: Message & { sender: Pick<User, 'role' | 'name'> }): MessageDto => ({
  id: m.id,
  patientId: m.patientId,
  body: m.body,
  sentAt: m.sentAt.toISOString(),
  senderId: m.senderId,
  senderRole: m.sender.role as any,
  senderName: m.sender.name,
  ...meta(m),
});

export const toNotificationDto = (n: Notification): NotificationDto => ({
  id: n.id,
  userId: n.userId,
  type: n.type,
  title: n.title,
  body: n.body,
  data: parseJson<Record<string, unknown>>(n.data, {}),
  readAt: iso(n.readAt),
  ...meta(n),
});

export const toAshaWorkerDto = (a: ASHAWorker & { user: Pick<User, 'name' | 'phone'> }): AshaWorkerDto => ({
  id: a.id,
  userId: a.userId,
  name: a.user.name,
  phone: a.user.phone,
  ashaCode: a.ashaCode,
  village: a.village,
  district: a.district,
  subCentre: a.subCentre,
  phc: a.phc,
  ...meta(a),
});

export const toHospitalDto = (h: Hospital): HospitalDto => ({
  id: h.id,
  name: h.name,
  type: h.type as any,
  address: h.address,
  village: h.village,
  district: h.district,
  phone: h.phone,
  latitude: h.latitude,
  longitude: h.longitude,
  has24x7: h.has24x7,
  hasBloodBank: h.hasBloodBank,
  hasCEmONC: h.hasCEmONC,
  isActive: h.isActive,
  ...meta(h),
});
