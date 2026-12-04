import { assessRisk } from '@matruraksha/risk-engine';
import type { CheckinInput, ObservationType, SymptomCode } from '@matruraksha/shared';
import { prisma } from '../../database/prisma';
import { assertPatientAccess } from '../../services/access';
import { audit } from '../../services/audit';
import { checkinInclude, toCheckinDto } from '../../services/mappers';
import { notifyUser } from '../../services/notify';
import { getRuleSet } from '../../services/settings';
import type { AuthContext } from '../../types';
import { forbidden } from '../../utils/errors';

const OBS: Array<{ field: keyof CheckinInput['observations']; type: ObservationType; unit: string }> = [
  { field: 'bpSystolic', type: 'BP_SYSTOLIC', unit: 'mmHg' },
  { field: 'bpDiastolic', type: 'BP_DIASTOLIC', unit: 'mmHg' },
  { field: 'temperatureC', type: 'TEMPERATURE_C', unit: 'C' },
  { field: 'weightKg', type: 'WEIGHT_KG', unit: 'kg' },
  { field: 'hbGdl', type: 'HB_G_DL', unit: 'g/dL' },
];

export interface CheckinResult {
  duplicate: boolean;
  checkin: ReturnType<typeof toCheckinDto>;
}

/**
 * Stores a check-in (idempotent on the client-generated id), re-runs the risk engine on the server with
 * the authoritative rule set, and escalates YELLOW/RED/follow-ups to the assigned ASHA worker.
 */
export async function createCheckin(auth: AuthContext, input: CheckinInput): Promise<CheckinResult> {
  const patient = await assertPatientAccess(auth, input.patientId);
  if (auth.role === 'ADMIN') throw forbidden('ADMIN_CANNOT_SUBMIT_CHECKIN');
  if (auth.role === 'MOTHER' && input.source !== 'MOTHER_APP') throw forbidden('INVALID_SOURCE');

  const existing = await prisma.healthCheckin.findUnique({ where: { id: input.id }, include: checkinInclude });
  if (existing) {
    if (existing.patientId !== input.patientId) throw forbidden('CHECKIN_ID_CONFLICT');
    return { duplicate: true, checkin: toCheckinDto(existing) };
  }

  const ruleSet = await getRuleSet();
  const symptoms: Partial<Record<SymptomCode, boolean>> = {};
  for (const s of input.symptoms) symptoms[s.code] = s.present;
  const result = assessRisk(
    { symptoms, observations: input.observations, medicinesTaken: input.medicinesTaken, checkupAttended: input.checkupAttended },
    ruleSet,
  );

  const needsEscalation = result.escalation !== 'NONE';
  const asha = patient.assignedAshaId
    ? await prisma.aSHAWorker.findUnique({ where: { id: patient.assignedAshaId }, include: { user: { select: { status: true } } } })
    : null;
  const ashaActive = asha?.user.status === 'ACTIVE';
  const escalationStatus = !needsEscalation ? 'NOT_REQUIRED' : ashaActive ? 'NOTIFIED' : 'PENDING';

  const pregnancyId =
    input.pregnancyId ??
    (await prisma.pregnancy.findFirst({ where: { patientId: patient.id, status: 'ACTIVE', deletedAt: null }, orderBy: { createdAt: 'desc' }, select: { id: true } }))?.id ??
    null;
  const recordedAt = new Date(input.recordedAt);

  await prisma.$transaction(async (tx) => {
    await tx.healthCheckin.create({
      data: {
        id: input.id,
        patientId: patient.id,
        pregnancyId,
        submittedById: auth.userId,
        source: input.source,
        language: input.language,
        pregnancyWeek: input.pregnancyWeek ?? null,
        medicinesTaken: input.medicinesTaken ?? null,
        checkupAttended: input.checkupAttended ?? null,
        voiceTranscript: input.voiceTranscript ?? null,
        transcriptConfirmed: input.transcriptConfirmed,
        notes: input.notes ?? null,
        recordedAt,
        symptoms: { create: input.symptoms.map((s) => ({ code: s.code, present: s.present, inputMethod: s.inputMethod })) },
      },
    });
    const obs = OBS.filter((o) => typeof input.observations[o.field] === 'number');
    if (obs.length) {
      await tx.healthObservation.createMany({
        data: obs.map((o) => ({
          patientId: patient.id,
          checkinId: input.id,
          type: o.type,
          value: input.observations[o.field] as number,
          unit: o.unit,
          recordedById: auth.userId,
          recordedAt,
        })),
      });
    }
    await tx.riskAssessment.create({
      data: {
        patientId: patient.id,
        checkinId: input.id,
        level: result.level,
        detectedSigns: JSON.stringify(result.detectedSigns),
        reasons: JSON.stringify(result.reasons),
        followUps: JSON.stringify(result.followUps),
        recommendedAction: result.recommendedAction,
        ruleSetVersion: result.ruleSetVersion,
        escalationStatus,
        assessedAt: new Date(result.assessedAt),
      },
    });
    // Only move the dashboard "latest risk" forward in time (an old offline check-in must not overwrite a newer one).
    const newer = await tx.healthCheckin.findFirst({
      where: { patientId: patient.id, recordedAt: { gt: recordedAt }, id: { not: input.id } },
      select: { id: true },
    });
    if (!newer) await tx.patient.update({ where: { id: patient.id }, data: { latestRiskLevel: result.level } });
  });

  await audit(auth, 'CHECKIN_CREATE', 'HealthCheckin', input.id, { level: result.level });

  if (needsEscalation && asha && ashaActive) {
    const titleKey = result.level === 'RED' ? 'notify.riskRedTitle' : result.level === 'YELLOW' ? 'notify.riskYellowTitle' : 'notify.followUpTitle';
    await notifyUser({
      userId: asha.userId,
      type: result.level === 'RED' ? 'RISK_RED' : result.level === 'YELLOW' ? 'RISK_YELLOW' : 'FOLLOW_UP',
      titleKey,
      bodyKey: 'notify.riskBody',
      params: { name: patient.name, code: patient.patientCode },
      data: { patientId: patient.id, checkinId: input.id, level: result.level },
      push: result.level !== 'GREEN',
      channelId: result.level === 'RED' ? 'sos_alerts' : 'default',
    });
  }

  const saved = await prisma.healthCheckin.findUniqueOrThrow({ where: { id: input.id }, include: checkinInclude });
  return { duplicate: false, checkin: toCheckinDto(saved) };
}
