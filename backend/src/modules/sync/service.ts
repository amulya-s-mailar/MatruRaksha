import type { Prisma } from '@prisma/client';
import {
  ENTITY_SCHEMAS,
  type PushableEntity,
  type Role,
  type SyncOp,
  type SyncOpResult,
  type SyncPullResponse,
} from '@matruraksha/shared';
import { prisma } from '../../database/prisma';
import { accessiblePatientIds, canAccessPatient } from '../../services/access';
import { audit } from '../../services/audit';
import {
  checkinInclude,
  toAncDto,
  toAshaVisitDto,
  toAshaWorkerDto,
  toAttemptDto,
  toCheckinDto,
  toEmergencyDto,
  toFamilyContactDto,
  toHospitalDto,
  toMessageDto,
  toNotificationDto,
  toPatientDto,
  toPmsmaDto,
  toPregnancyDto,
  toReferralDto,
  toReminderDto,
  toReminderLogDto,
  toVaccinationDto,
} from '../../services/mappers';
import { notifyUser } from '../../services/notify';
import type { AuthContext } from '../../types';
import { AppError } from '../../utils/errors';
import { createCheckin } from '../checkins/service';
import { markInAppDelivered, recomputeAggregates, triggerSos, upsertDeviceAttempt } from '../sos/service';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Result = Omit<SyncOpResult, 'opId' | 'entity' | 'entityId'>;

class Rejected extends Error {}

/**
 * Generic handler for mutable, patient-owned records with last-writer-safe conflict detection:
 * an update is applied only if the server copy has not changed since the version the device based its edit on.
 */
interface MutableConfig {
  delegate: () => any;
  writers: Role[];
  toData: (p: any, auth: AuthContext) => Record<string, unknown>;
  toDto: (row: any) => { id: string; updatedAt: string };
  include?: Record<string, unknown>;
}

const d = (s: string | null | undefined) => (s ? new Date(s) : null);

const MUTABLE: Partial<Record<PushableEntity, MutableConfig>> = {
  familyContact: {
    delegate: () => prisma.familyContact,
    writers: ['MOTHER', 'ASHA'],
    toData: (p) => ({ name: p.name, relation: p.relation, phone: p.phone, isPrimary: p.isPrimary, notifyOnSos: p.notifyOnSos }),
    toDto: toFamilyContactDto,
  },
  pregnancy: {
    delegate: () => prisma.pregnancy,
    writers: ['MOTHER', 'ASHA'],
    toData: (p) => ({
      lmpDate: p.lmpDate ?? null,
      eddDate: p.eddDate,
      gravida: p.gravida ?? null,
      para: p.para ?? null,
      status: p.status,
      rchId: p.rchId ?? null,
      highRiskFactors: JSON.stringify(p.highRiskFactors ?? []),
    }),
    toDto: toPregnancyDto,
  },
  ancVisit: {
    delegate: () => prisma.aNCVisit,
    writers: ['ASHA'],
    toData: (p) => ({
      visitNumber: p.visitNumber,
      scheduledDate: p.scheduledDate ?? null,
      completedDate: p.completedDate ?? null,
      facility: p.facility ?? null,
      status: p.status,
      notes: p.notes ?? null,
    }),
    toDto: toAncDto,
  },
  vaccination: {
    delegate: () => prisma.vaccination,
    writers: ['ASHA'],
    toData: (p) => ({ vaccine: p.vaccine, dueDate: p.dueDate ?? null, givenDate: p.givenDate ?? null, status: p.status, notes: p.notes ?? null }),
    toDto: toVaccinationDto,
  },
  pmsmaVisit: {
    delegate: () => prisma.pMSMAVisit,
    writers: ['ASHA'],
    toData: (p) => ({
      scheduledDate: p.scheduledDate,
      attendedDate: p.attendedDate ?? null,
      facility: p.facility ?? null,
      status: p.status,
      findings: p.findings ?? null,
    }),
    toDto: toPmsmaDto,
  },
  reminder: {
    delegate: () => prisma.medicineReminder,
    writers: ['MOTHER', 'ASHA'],
    toData: (p, auth) => ({
      type: p.type,
      title: p.title,
      notes: p.notes ?? null,
      scheduleType: p.scheduleType,
      timeOfDay: p.timeOfDay,
      startDate: p.startDate,
      endDate: p.endDate ?? null,
      nextDueAt: new Date(p.nextDueAt),
      status: p.status,
      snoozedUntil: d(p.snoozedUntil),
      lastCompletedAt: d(p.lastCompletedAt),
      createdById: auth.userId,
    }),
    toDto: toReminderDto,
  },
  ashaVisit: {
    delegate: () => prisma.aSHAVisit,
    writers: ['ASHA'],
    toData: (p, auth) => ({
      ashaId: auth.ashaWorkerId,
      visitDate: new Date(p.visitDate),
      visitType: p.visitType,
      observations: p.observations ?? null,
      bpSystolic: p.bpSystolic ?? null,
      bpDiastolic: p.bpDiastolic ?? null,
      weightKg: p.weightKg ?? null,
      hbGdl: p.hbGdl ?? null,
      ifaTabletsGiven: p.ifaTabletsGiven ?? null,
      ifaAdherence: p.ifaAdherence,
      nextVisitDate: p.nextVisitDate ?? null,
      riskLevel: p.riskLevel ?? null,
    }),
    toDto: toAshaVisitDto,
  },
  referral: {
    delegate: () => prisma.referral,
    writers: ['ASHA'],
    toData: (p, auth) => ({
      ashaId: auth.ashaWorkerId,
      hospitalId: p.hospitalId ?? null,
      reason: p.reason,
      urgency: p.urgency,
      status: p.status,
      referredAt: new Date(p.referredAt),
      outcome: p.outcome ?? null,
    }),
    toDto: toReferralDto,
  },
};

async function applyMutable(auth: AuthContext, op: SyncOp, payload: any, cfg: MutableConfig): Promise<Result> {
  if (!cfg.writers.includes(auth.role)) throw new Rejected('ROLE_NOT_ALLOWED');
  const delegate = cfg.delegate();
  const existing = await delegate.findUnique({ where: { id: op.entityId } });
  const patientId: string = existing?.patientId ?? payload.patientId;
  if (!(await canAccessPatient(auth, patientId))) throw new Rejected('PATIENT_NOT_ACCESSIBLE');
  if (existing && payload.patientId && existing.patientId !== payload.patientId) throw new Rejected('PATIENT_MISMATCH');

  if (existing) {
    // Conflict detection: never overwrite a newer server version with a stale edit.
    const base = op.baseUpdatedAt ? new Date(op.baseUpdatedAt) : null;
    if (!base || existing.updatedAt.getTime() > base.getTime()) {
      return { status: 'CONFLICT', error: 'SERVER_VERSION_NEWER', serverRecord: cfg.toDto(existing) };
    }
    const data = op.op === 'delete' ? { deletedAt: new Date() } : { ...cfg.toData(payload, auth), deletedAt: null };
    const updated = await delegate.update({ where: { id: op.entityId }, data });
    return { status: 'APPLIED', serverRecord: cfg.toDto(updated) };
  }
  if (op.op === 'delete') return { status: 'APPLIED' }; // deleting something the server never had
  const created = await delegate.create({ data: { id: op.entityId, patientId: payload.patientId, ...cfg.toData(payload, auth) } });
  return { status: 'APPLIED', serverRecord: cfg.toDto(created) };
}

async function applyPatient(auth: AuthContext, op: SyncOp, payload: any): Promise<Result> {
  if (auth.role === 'ADMIN' || op.op === 'delete') throw new Rejected('NOT_ALLOWED');
  const existing = await prisma.patient.findUnique({ where: { id: op.entityId } });
  if (!existing || !(await canAccessPatient(auth, existing.id))) throw new Rejected('PATIENT_NOT_ACCESSIBLE');
  const base = op.baseUpdatedAt ? new Date(op.baseUpdatedAt) : null;
  if (!base || existing.updatedAt.getTime() > base.getTime()) {
    return { status: 'CONFLICT', error: 'SERVER_VERSION_NEWER', serverRecord: toPatientDto(existing) };
  }
  const updated = await prisma.patient.update({
    where: { id: existing.id },
    data: {
      name: payload.name,
      age: payload.age ?? null,
      village: payload.village,
      district: payload.district,
      address: payload.address ?? null,
      bloodGroup: payload.bloodGroup ?? null,
      // Phone is the login id for mothers — only changeable by an administrator.
      ...(typeof payload.consentSms === 'boolean' && auth.role === 'MOTHER' ? { consentSms: payload.consentSms } : {}),
    },
  });
  if (payload.preferredLanguage && existing.userId === auth.userId) {
    await prisma.user.update({ where: { id: auth.userId }, data: { preferredLanguage: payload.preferredLanguage } });
  }
  await audit(auth, 'PATIENT_UPDATE', 'Patient', existing.id);
  return { status: 'APPLIED', serverRecord: toPatientDto(updated) };
}

async function applyOp(auth: AuthContext, op: SyncOp): Promise<Result> {
  const schema = ENTITY_SCHEMAS[op.entity];
  const parsed = op.op === 'delete' ? { success: true as const, data: op.payload } : schema.safeParse(op.payload);
  if (!parsed.success) throw new Rejected(`VALIDATION_ERROR:${parsed.error.issues.map((i) => i.path.join('.')).join(',')}`);
  const payload = parsed.data as any;
  if (op.op !== 'delete' && payload.id !== op.entityId) throw new Rejected('ENTITY_ID_MISMATCH');

  switch (op.entity) {
    case 'patient':
      return applyPatient(auth, op, payload);
    case 'checkin': {
      if (op.op === 'delete') throw new Rejected('CHECKINS_ARE_IMMUTABLE');
      const r = await createCheckin(auth, payload);
      return { status: r.duplicate ? 'DUPLICATE' : 'APPLIED', serverRecord: r.checkin };
    }
    case 'emergencyEvent': {
      if (op.op === 'delete') throw new Rejected('SOS_CANNOT_BE_DELETED');
      const r = await triggerSos(auth, { event: payload, deviceAttempts: [] }, { waitForDeliveryMs: 0 });
      return { status: r.created ? 'APPLIED' : 'DUPLICATE', serverRecord: r.event };
    }
    case 'emergencyDeliveryAttempt': {
      const ev = await prisma.emergencyEvent.findUnique({ where: { id: payload.emergencyEventId }, select: { patientId: true } });
      if (!ev || !(await canAccessPatient(auth, ev.patientId))) throw new Rejected('EVENT_NOT_FOUND');
      const a = await upsertDeviceAttempt(payload.emergencyEventId, payload);
      await recomputeAggregates(payload.emergencyEventId);
      return { status: 'APPLIED', serverRecord: toAttemptDto(a) };
    }
    case 'reminderLog': {
      if (!(await canAccessPatient(auth, payload.patientId))) throw new Rejected('PATIENT_NOT_ACCESSIBLE');
      const reminder = await prisma.medicineReminder.findUnique({ where: { id: payload.reminderId }, select: { patientId: true } });
      if (!reminder || reminder.patientId !== payload.patientId) throw new Rejected('REMINDER_NOT_FOUND');
      const existing = await prisma.reminderLog.findUnique({ where: { id: payload.id } });
      if (existing) return { status: 'DUPLICATE', serverRecord: toReminderLogDto(existing) };
      const row = await prisma.reminderLog.create({
        data: { id: payload.id, reminderId: payload.reminderId, patientId: payload.patientId, action: payload.action, at: new Date(payload.at) },
      });
      return { status: 'APPLIED', serverRecord: toReminderLogDto(row) };
    }
    case 'message': {
      if (auth.role === 'ADMIN') throw new Rejected('ROLE_NOT_ALLOWED');
      if (!(await canAccessPatient(auth, payload.patientId))) throw new Rejected('PATIENT_NOT_ACCESSIBLE');
      const existing = await prisma.message.findUnique({ where: { id: payload.id }, include: { sender: true } });
      if (existing) return { status: 'DUPLICATE', serverRecord: toMessageDto(existing) };
      const row = await prisma.message.create({
        data: { id: payload.id, patientId: payload.patientId, senderId: auth.userId, body: payload.body, sentAt: new Date(payload.sentAt) },
        include: { sender: true },
      });
      await notifyMessageRecipient(auth, payload.patientId);
      return { status: 'APPLIED', serverRecord: toMessageDto(row) };
    }
    case 'notification': {
      const n = await prisma.notification.findUnique({ where: { id: payload.id } });
      if (!n || n.userId !== auth.userId) throw new Rejected('NOTIFICATION_NOT_FOUND');
      const row = n.readAt ? n : await prisma.notification.update({ where: { id: n.id }, data: { readAt: new Date(payload.readAt) } });
      return { status: 'APPLIED', serverRecord: toNotificationDto(row) };
    }
    default: {
      const cfg = MUTABLE[op.entity];
      if (!cfg) throw new Rejected('UNSUPPORTED_ENTITY');
      return applyMutable(auth, op, payload, cfg);
    }
  }
}

export async function notifyMessageRecipient(auth: AuthContext, patientId: string) {
  const patient = await prisma.patient.findUnique({ where: { id: patientId }, include: { assignedAsha: true } });
  if (!patient) return;
  const recipient = auth.role === 'MOTHER' ? patient.assignedAsha?.userId : patient.userId;
  if (recipient) {
    await notifyUser({ userId: recipient, type: 'MESSAGE', titleKey: 'notify.messageTitle', bodyKey: 'notify.messageBody', params: { name: auth.name }, data: { patientId }, push: true });
  }
}

/** Applies a batch of outbox operations in order. Each op is independent: one failure never blocks the rest. */
export async function pushOps(auth: AuthContext, deviceId: string, ops: SyncOp[]): Promise<SyncOpResult[]> {
  const results: SyncOpResult[] = [];
  for (const op of ops) {
    const base = { opId: op.opId, entity: op.entity, entityId: op.entityId };
    const seen = await prisma.syncQueue.findUnique({ where: { id: op.opId } });
    if (seen) {
      // Already processed (e.g. the response was lost on a flaky connection) — never apply twice.
      results.push({ ...base, status: 'DUPLICATE', error: seen.error ?? undefined, serverRecord: await currentRecord(op.entity, op.entityId) });
      continue;
    }
    let r: Result;
    try {
      r = await applyOp(auth, op);
    } catch (e) {
      const msg = e instanceof Rejected ? e.message : e instanceof AppError ? e.code : 'INTERNAL_ERROR';
      r = { status: 'REJECTED', error: msg };
    }
    await prisma.syncQueue.create({
      data: {
        id: op.opId,
        userId: auth.userId,
        deviceId,
        entity: op.entity,
        entityId: op.entityId,
        operation: op.op,
        // Payload is kept only for conflicts (so both versions are preserved for review).
        payload: r.status === 'CONFLICT' ? JSON.stringify(op.payload) : '{}',
        baseUpdatedAt: op.baseUpdatedAt ? new Date(op.baseUpdatedAt) : null,
        status: r.status,
        error: r.error ?? null,
      },
    });
    results.push({ ...base, ...r });
  }
  return results;
}

async function currentRecord(entity: string, id: string): Promise<SyncOpResult['serverRecord']> {
  switch (entity) {
    case 'checkin': {
      const c = await prisma.healthCheckin.findUnique({ where: { id }, include: checkinInclude });
      return c ? toCheckinDto(c) : undefined;
    }
    case 'emergencyEvent': {
      const e = await prisma.emergencyEvent.findUnique({ where: { id } });
      return e ? toEmergencyDto(e) : undefined;
    }
    default: {
      const cfg = MUTABLE[entity as PushableEntity];
      if (!cfg) return undefined;
      const row = await cfg.delegate().findUnique({ where: { id } });
      return row ? cfg.toDto(row) : undefined;
    }
  }
}

/** Returns every record the caller may see that changed after `since` (including soft-deleted rows). */
export async function pull(auth: AuthContext, since: Date | null): Promise<SyncPullResponse> {
  const serverTime = new Date();
  // 2 s overlap protects against writes committed in the same instant as the previous pull; upserts are idempotent.
  const changed = since ? { updatedAt: { gt: new Date(since.getTime() - 2000) } } : {};
  const ids = await accessiblePatientIds(auth);
  const inPatients = { patientId: { in: ids } };
  const where = (extra: object = {}) => ({ ...inPatients, ...changed, ...extra });

  const [patients, pregnancies, contacts, checkins, anc, vacc, pmsma, reminders, reminderLogs, visits, referrals, events, messages] =
    await Promise.all([
      prisma.patient.findMany({ where: { id: { in: ids }, ...changed } }),
      prisma.pregnancy.findMany({ where: where() }),
      prisma.familyContact.findMany({ where: where() }),
      prisma.healthCheckin.findMany({ where: where(), include: checkinInclude, orderBy: { recordedAt: 'desc' }, take: 2000 }),
      prisma.aNCVisit.findMany({ where: where() }),
      prisma.vaccination.findMany({ where: where() }),
      prisma.pMSMAVisit.findMany({ where: where() }),
      prisma.medicineReminder.findMany({ where: where() }),
      prisma.reminderLog.findMany({ where: where(), orderBy: { at: 'desc' }, take: 2000 }),
      prisma.aSHAVisit.findMany({ where: where() }),
      prisma.referral.findMany({ where: where() }),
      prisma.emergencyEvent.findMany({ where: where() }),
      prisma.message.findMany({ where: where(), include: { sender: { select: { role: true, name: true } } }, orderBy: { sentAt: 'desc' }, take: 2000 }),
    ]);

  const eventIds = (await prisma.emergencyEvent.findMany({ where: inPatients, select: { id: true } })).map((e) => e.id);
  const attempts = await prisma.emergencyDeliveryAttempt.findMany({ where: { emergencyEventId: { in: eventIds }, ...changed } });
  const notifications = await prisma.notification.findMany({ where: { userId: auth.userId, ...changed }, orderBy: { createdAt: 'desc' }, take: 500 });

  let ashaWhere: Prisma.ASHAWorkerWhereInput | null = null;
  if (auth.role === 'ASHA' && auth.ashaWorkerId) ashaWhere = { id: auth.ashaWorkerId };
  if (auth.role === 'MOTHER') {
    const ashaIds = patients.map((p) => p.assignedAshaId).filter((x): x is string => !!x);
    const own = auth.patientId ? await prisma.patient.findUnique({ where: { id: auth.patientId }, select: { assignedAshaId: true } }) : null;
    if (own?.assignedAshaId) ashaIds.push(own.assignedAshaId);
    ashaWhere = { id: { in: [...new Set(ashaIds)] } };
  }
  // ASHA details are always sent in full (small) so reassignment shows up immediately.
  const ashaWorkers = ashaWhere ? await prisma.aSHAWorker.findMany({ where: ashaWhere, include: { user: { select: { name: true, phone: true } } } }) : [];
  const hospitals = await prisma.hospital.findMany({ where: changed });

  if (auth.role === 'ASHA' && auth.ashaWorkerId) {
    const active = events.filter((e) => e.status === 'ACTIVE' || e.status === 'ACKNOWLEDGED').map((e) => e.id);
    await markInAppDelivered(auth.ashaWorkerId, active);
  }

  return {
    serverTime: serverTime.toISOString(),
    records: {
      patient: patients.map(toPatientDto),
      pregnancy: pregnancies.map(toPregnancyDto),
      familyContact: contacts.map(toFamilyContactDto),
      checkin: checkins.map(toCheckinDto),
      ancVisit: anc.map(toAncDto),
      vaccination: vacc.map(toVaccinationDto),
      pmsmaVisit: pmsma.map(toPmsmaDto),
      reminder: reminders.map(toReminderDto),
      reminderLog: reminderLogs.map(toReminderLogDto),
      ashaVisit: visits.map(toAshaVisitDto),
      referral: referrals.map(toReferralDto),
      emergencyEvent: events.map(toEmergencyDto),
      emergencyDeliveryAttempt: attempts.map(toAttemptDto),
      message: messages.map(toMessageDto),
      notification: notifications.map(toNotificationDto),
      ashaWorker: ashaWorkers.map(toAshaWorkerDto),
      hospital: hospitals.map(toHospitalDto),
    },
  };
}
