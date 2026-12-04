import { randomUUID } from 'node:crypto';
import type { EmergencyDeliveryAttempt, EmergencyEvent } from '@prisma/client';
import {
  aggregateDeliveryStatus,
  buildSosMessage,
  isValidIndianMobile,
  maskPhone,
  nextDeliveryStatus,
  toE164,
  type DeliveryAttemptInput,
  type DeliveryStatus,
  type EmergencyEventInput,
} from '@matruraksha/shared';
import { config } from '../../config';
import { prisma } from '../../database/prisma';
import { assertPatientAccess } from '../../services/access';
import { audit } from '../../services/audit';
import { toAttemptDto, toEmergencyDto } from '../../services/mappers';
import { notifyUser, localizedFor } from '../../services/notify';
import { getPushProvider } from '../../services/providers/push';
import { getSmsProvider, ProviderNotConfiguredError } from '../../services/providers/sms';
import type { AuthContext } from '../../types';
import { badRequest, forbidden, notFound } from '../../utils/errors';
import { logger } from '../../utils/logger';

/** Errors that will never succeed on retry. */
const PERMANENT_ERRORS = new Set(['sms_provider_not_configured', 'push_provider_not_configured', 'invalid_number', 'no_registered_device', 'recipient_missing']);

const ashaRef = (ashaId: string) => `asha:${ashaId}`;
const tokenRef = (tokenId: string) => `token:${tokenId}`;

function backoffMs(attemptCount: number): number {
  // 30s, 60s, 120s, 240s … capped at 10 minutes
  return Math.min(10 * 60_000, 30_000 * 2 ** Math.max(0, attemptCount - 1));
}

const SMS_CHANNELS = ['SMS_GATEWAY', 'SMS_DEVICE', 'SMS_COMPOSER'];
const PUSH_CHANNELS = ['IN_APP', 'PUSH'];

export async function recomputeAggregates(eventId: string): Promise<void> {
  const attempts = await prisma.emergencyDeliveryAttempt.findMany({ where: { emergencyEventId: eventId }, select: { channel: true, status: true } });
  const sms = aggregateDeliveryStatus(attempts.filter((a) => SMS_CHANNELS.includes(a.channel)).map((a) => a.status as DeliveryStatus));
  const push = aggregateDeliveryStatus(attempts.filter((a) => PUSH_CHANNELS.includes(a.channel)).map((a) => a.status as DeliveryStatus));
  await prisma.emergencyEvent.update({ where: { id: eventId }, data: { smsStatus: sms, pushStatus: push } });
}

/** Insert or merge a device-reported attempt. Status can only move forward (see nextDeliveryStatus). */
export async function upsertDeviceAttempt(eventId: string, a: DeliveryAttemptInput): Promise<EmergencyDeliveryAttempt> {
  if (a.emergencyEventId !== eventId) throw badRequest('ATTEMPT_EVENT_MISMATCH');
  const existing = await prisma.emergencyDeliveryAttempt.findUnique({ where: { id: a.id } });
  if (existing) {
    if (existing.emergencyEventId !== eventId || existing.origin !== 'DEVICE') throw badRequest('ATTEMPT_ID_CONFLICT');
    return prisma.emergencyDeliveryAttempt.update({
      where: { id: a.id },
      data: {
        status: nextDeliveryStatus(existing.status as DeliveryStatus, a.status),
        attemptCount: Math.max(existing.attemptCount, a.attemptCount),
        lastError: a.lastError ?? existing.lastError,
        providerMessageId: a.providerMessageId ?? existing.providerMessageId,
      },
    });
  }
  return prisma.emergencyDeliveryAttempt.create({
    data: {
      id: a.id,
      emergencyEventId: eventId,
      channel: a.channel,
      recipientType: a.recipientType,
      recipientRef: a.recipientRef ?? null,
      recipientPhoneMasked: a.recipientPhoneMasked ?? null,
      status: a.status,
      attemptCount: a.attemptCount,
      lastError: a.lastError ?? null,
      providerMessageId: a.providerMessageId ?? null,
      origin: 'DEVICE',
    },
  });
}

async function eventContext(eventId: string) {
  const event = await prisma.emergencyEvent.findUnique({
    where: { id: eventId },
    include: {
      patient: { include: { familyContacts: { where: { deletedAt: null } } } },
      assignedAsha: { include: { user: true } },
    },
  });
  if (!event) throw notFound('SOS_NOT_FOUND');
  return event;
}

/** Creates the server-side delivery attempts for a newly received SOS (all start QUEUED or a permanent FAILED). */
async function createServerAttempts(eventId: string): Promise<string[]> {
  const ev = await eventContext(eventId);
  const toProcess: string[] = [];
  const deviceAttempts = await prisma.emergencyDeliveryAttempt.findMany({ where: { emergencyEventId: eventId, origin: 'DEVICE' } });
  const deviceSmsOk = new Set(
    deviceAttempts.filter((a) => a.channel === 'SMS_DEVICE' && (a.status === 'SENT_TO_PROVIDER' || a.status === 'DELIVERED')).map((a) => a.recipientRef),
  );

  const asha = ev.assignedAsha && ev.assignedAsha.user.status === 'ACTIVE' ? ev.assignedAsha : null;
  if (asha) {
    // 1. In-app alert: DELIVERED only once the ASHA's own device fetches it.
    await prisma.emergencyDeliveryAttempt.create({
      data: { id: randomUUID(), emergencyEventId: eventId, channel: 'IN_APP', recipientType: 'ASHA', recipientRef: ashaRef(asha.id), status: 'QUEUED', origin: 'SERVER' },
    });
    await notifyUser({
      userId: asha.userId,
      type: 'SOS_ALERT',
      titleKey: 'notify.sosTitle',
      bodyKey: 'notify.sosBody',
      params: { name: ev.patient.name, code: ev.patient.patientCode, village: ev.patient.village },
      data: { emergencyEventId: eventId, patientId: ev.patientId },
    });
    // 2. Push to each registered device of the ASHA.
    const tokens = await prisma.deviceToken.findMany({ where: { userId: asha.userId } });
    if (tokens.length === 0) {
      await prisma.emergencyDeliveryAttempt.create({
        data: { id: randomUUID(), emergencyEventId: eventId, channel: 'PUSH', recipientType: 'ASHA', recipientRef: ashaRef(asha.id), status: 'FAILED', lastError: 'no_registered_device', origin: 'SERVER' },
      });
    }
    for (const t of tokens) {
      const id = randomUUID();
      await prisma.emergencyDeliveryAttempt.create({
        data: { id, emergencyEventId: eventId, channel: 'PUSH', recipientType: 'ASHA', recipientRef: tokenRef(t.id), status: 'QUEUED', origin: 'SERVER' },
      });
      toProcess.push(id);
    }
  }

  // 3. SMS gateway to family + ASHA — only with the patient's SMS consent.
  if (ev.patient.consentSms) {
    const recipients: Array<{ ref: string; type: 'FAMILY' | 'ASHA'; phone: string }> = ev.patient.familyContacts
      .filter((c) => c.notifyOnSos)
      .map((c) => ({ ref: c.id, type: 'FAMILY' as const, phone: c.phone }));
    if (asha) recipients.push({ ref: ashaRef(asha.id), type: 'ASHA', phone: asha.user.phone });
    for (const r of recipients) {
      if (deviceSmsOk.has(r.ref)) continue; // the phone already handed this SMS to the carrier
      const id = randomUUID();
      const valid = isValidIndianMobile(r.phone);
      await prisma.emergencyDeliveryAttempt.create({
        data: {
          id,
          emergencyEventId: eventId,
          channel: 'SMS_GATEWAY',
          recipientType: r.type,
          recipientRef: r.ref,
          recipientPhoneMasked: maskPhone(r.phone),
          status: valid ? 'QUEUED' : 'FAILED',
          lastError: valid ? null : 'invalid_number',
          origin: 'SERVER',
        },
      });
      if (valid) toProcess.push(id);
    }
  }
  await recomputeAggregates(eventId);
  return toProcess;
}

/** Performs one send for a server-side attempt and records the honest outcome. */
export async function processAttempt(attemptId: string): Promise<void> {
  const attempt = await prisma.emergencyDeliveryAttempt.findUnique({ where: { id: attemptId } });
  if (!attempt || attempt.origin !== 'SERVER') return;
  if (attempt.status === 'DELIVERED' || attempt.status === 'SENT_TO_PROVIDER') return;
  const ev = await eventContext(attempt.emergencyEventId);
  if (ev.status === 'CANCELLED' || ev.status === 'RESOLVED') return;

  await prisma.emergencyDeliveryAttempt.update({ where: { id: attemptId }, data: { status: 'ATTEMPTED', attemptCount: { increment: 1 }, nextRetryAt: null } });
  const attemptCount = attempt.attemptCount + 1;
  try {
    let providerMessageId: string | undefined;
    if (attempt.channel === 'SMS_GATEWAY') {
      let phone: string | null = null;
      if (attempt.recipientRef?.startsWith('asha:')) phone = ev.assignedAsha?.user.phone ?? null;
      else phone = ev.patient.familyContacts.find((c) => c.id === attempt.recipientRef)?.phone ?? null;
      if (!phone) throw new Error('recipient_missing');
      const text = buildSosMessage({
        patientCode: ev.patient.patientCode,
        patientName: ev.patient.name,
        latitude: ev.latitude,
        longitude: ev.longitude,
        accuracyMeters: ev.locationAccuracy,
        triggeredAt: ev.triggeredAt,
        ashaCode: ev.assignedAsha?.ashaCode ?? null,
      });
      providerMessageId = (await getSmsProvider().send(toE164(phone), text)).providerMessageId;
    } else if (attempt.channel === 'PUSH') {
      const tokenId = attempt.recipientRef?.replace(/^token:/, '') ?? '';
      const token = await prisma.deviceToken.findUnique({ where: { id: tokenId }, include: { user: true } });
      if (!token) throw new Error('no_registered_device');
      const lang = token.user.preferredLanguage;
      providerMessageId = (
        await getPushProvider().send(token.token, {
          title: localizedFor(lang, 'notify.sosTitle', { name: ev.patient.name }),
          body: localizedFor(lang, 'notify.sosBody', { code: ev.patient.patientCode, village: ev.patient.village }),
          data: { type: 'SOS_ALERT', emergencyEventId: ev.id, patientId: ev.patientId },
          channelId: 'sos_alerts',
        })
      ).providerMessageId;
    } else {
      return;
    }
    await prisma.emergencyDeliveryAttempt.update({
      where: { id: attemptId },
      data: { status: 'SENT_TO_PROVIDER', providerMessageId: providerMessageId ?? null, lastError: null },
    });
  } catch (e) {
    const message =
      e instanceof ProviderNotConfiguredError ? e.message : e instanceof Error ? e.message.slice(0, 200) : 'unknown_error';
    const permanent = PERMANENT_ERRORS.has(message) || message === 'INVALID_MOBILE_NUMBER';
    const retry = !permanent && attemptCount < config.delivery.maxAttempts;
    await prisma.emergencyDeliveryAttempt.update({
      where: { id: attemptId },
      data: { status: 'FAILED', lastError: message, nextRetryAt: retry ? new Date(Date.now() + backoffMs(attemptCount)) : null },
    });
    logger.warn('sos_delivery_failed', { channel: attempt.channel, attemptCount, retry, error: message });
  } finally {
    await recomputeAggregates(attempt.emergencyEventId);
  }
}

/** Retry worker body: re-sends failed, retryable server attempts whose backoff has elapsed. */
export async function runDeliveryRetries(now: Date = new Date()): Promise<number> {
  const due = await prisma.emergencyDeliveryAttempt.findMany({
    where: {
      origin: 'SERVER',
      status: 'FAILED',
      nextRetryAt: { lte: now },
      attemptCount: { lt: config.delivery.maxAttempts },
      emergencyEvent: { status: { in: ['ACTIVE', 'ACKNOWLEDGED'] } },
    },
    select: { id: true },
    take: 100,
  });
  for (const a of due) await processAttempt(a.id);
  return due.length;
}

/** Apply the parts of a device-sent event update the server accepts (location, mother's cancel). */
async function mergeDeviceUpdate(auth: AuthContext, existing: EmergencyEvent, incoming: EmergencyEventInput): Promise<void> {
  const data: Partial<EmergencyEvent> = {};
  const incomingLocAt = incoming.locationAt ? new Date(incoming.locationAt) : null;
  if (
    typeof incoming.latitude === 'number' &&
    typeof incoming.longitude === 'number' &&
    (existing.latitude == null || (incomingLocAt && (!existing.locationAt || incomingLocAt > existing.locationAt)))
  ) {
    Object.assign(data, {
      latitude: incoming.latitude,
      longitude: incoming.longitude,
      locationAccuracy: incoming.locationAccuracy ?? null,
      locationAt: incomingLocAt ?? new Date(),
    });
  }
  let cancelled = false;
  if (incoming.status === 'CANCELLED' && (existing.status === 'ACTIVE' || existing.status === 'ACKNOWLEDGED') && auth.role === 'MOTHER') {
    Object.assign(data, { status: 'CANCELLED', cancelledReason: incoming.cancelledReason ?? null, resolvedAt: new Date(), resolvedById: auth.userId });
    cancelled = true;
  }
  if (Object.keys(data).length) await prisma.emergencyEvent.update({ where: { id: existing.id }, data });
  if (cancelled) await onCancelled(existing.id, auth);
}

async function onCancelled(eventId: string, auth: AuthContext) {
  const ev = await eventContext(eventId);
  await audit(auth, 'SOS_CANCEL', 'EmergencyEvent', eventId);
  if (ev.assignedAsha) {
    await notifyUser({
      userId: ev.assignedAsha.userId,
      type: 'SOS_UPDATE',
      titleKey: 'notify.sosCancelledTitle',
      bodyKey: 'notify.sosCancelledBody',
      params: { name: ev.patient.name },
      data: { emergencyEventId: eventId, patientId: ev.patientId },
      push: true,
    });
  }
}

export interface TriggerResult {
  created: boolean;
  event: ReturnType<typeof toEmergencyDto>;
  attempts: ReturnType<typeof toAttemptDto>[];
}

/**
 * Receives an SOS from a device (directly or via the sync outbox). Idempotent on event.id:
 * re-sending the same event merges device attempts/location instead of creating a duplicate alert.
 */
export async function triggerSos(
  auth: AuthContext,
  input: { event: EmergencyEventInput; deviceAttempts: DeliveryAttemptInput[] },
  opts: { waitForDeliveryMs?: number } = {},
): Promise<TriggerResult> {
  const { event } = input;
  if (auth.role === 'ADMIN') throw forbidden('ADMIN_CANNOT_TRIGGER_SOS');
  const patient = await assertPatientAccess(auth, event.patientId);
  const existing = await prisma.emergencyEvent.findUnique({ where: { id: event.id } });

  if (existing) {
    if (existing.patientId !== event.patientId) throw badRequest('EVENT_ID_CONFLICT');
    for (const a of input.deviceAttempts) await upsertDeviceAttempt(existing.id, a);
    await mergeDeviceUpdate(auth, existing, event);
    await recomputeAggregates(existing.id);
    return { created: false, ...(await getEventWithAttempts(existing.id)) };
  }

  await prisma.emergencyEvent.create({
    data: {
      id: event.id,
      patientId: event.patientId,
      emergencyType: event.emergencyType,
      latitude: event.latitude ?? null,
      longitude: event.longitude ?? null,
      locationAccuracy: event.locationAccuracy ?? null,
      locationAt: event.locationAt ? new Date(event.locationAt) : null,
      triggeredAt: new Date(event.triggeredAt),
      // An SOS that was already cancelled on the device before it reached us is stored as cancelled (history only).
      status: event.status === 'CANCELLED' ? 'CANCELLED' : 'ACTIVE',
      cancelledReason: event.status === 'CANCELLED' ? event.cancelledReason ?? null : null,
      internetAvailable: event.internetAvailable,
      assignedAshaId: patient.assignedAshaId,
    },
  });
  for (const a of input.deviceAttempts) await upsertDeviceAttempt(event.id, a);
  await audit(auth, 'SOS_TRIGGER', 'EmergencyEvent', event.id, { internetAvailable: event.internetAvailable, hasLocation: event.latitude != null });

  if (event.status !== 'CANCELLED') {
    const ids = await createServerAttempts(event.id);
    const delivery = (async () => {
      for (const id of ids) await processAttempt(id);
    })().catch((e: unknown) => logger.error('sos_fanout_failed', { message: e instanceof Error ? e.message : String(e) }));
    const wait = opts.waitForDeliveryMs ?? 4000;
    await Promise.race([delivery, new Promise((r) => setTimeout(r, wait))]);
  }
  return { created: true, ...(await getEventWithAttempts(event.id)) };
}

export async function getEventWithAttempts(eventId: string) {
  const ev = await prisma.emergencyEvent.findUnique({ where: { id: eventId }, include: { deliveryAttempts: { orderBy: { createdAt: 'asc' } } } });
  if (!ev) throw notFound('SOS_NOT_FOUND');
  return { event: toEmergencyDto(ev), attempts: ev.deliveryAttempts.map(toAttemptDto) };
}

export async function getSosForUser(auth: AuthContext, eventId: string) {
  const ev = await prisma.emergencyEvent.findUnique({ where: { id: eventId }, select: { patientId: true } });
  if (!ev) throw notFound('SOS_NOT_FOUND');
  await assertPatientAccess(auth, ev.patientId);
  return getEventWithAttempts(eventId);
}

/** The ASHA's device fetched these alerts: their IN_APP attempts are now confirmed delivered. */
export async function markInAppDelivered(ashaWorkerId: string, eventIds: string[]): Promise<void> {
  if (!eventIds.length) return;
  const res = await prisma.emergencyDeliveryAttempt.updateMany({
    where: { emergencyEventId: { in: eventIds }, channel: 'IN_APP', recipientRef: ashaRef(ashaWorkerId), status: { not: 'DELIVERED' } },
    data: { status: 'DELIVERED', attemptCount: { increment: 1 } },
  });
  if (res.count) for (const id of eventIds) await recomputeAggregates(id);
}

export async function listActive(auth: AuthContext) {
  const where =
    auth.role === 'ADMIN'
      ? { status: { in: ['ACTIVE', 'ACKNOWLEDGED'] } }
      : auth.role === 'ASHA'
        ? { status: { in: ['ACTIVE', 'ACKNOWLEDGED'] }, patient: { assignedAshaId: auth.ashaWorkerId ?? '__none__' } }
        : { status: { in: ['ACTIVE', 'ACKNOWLEDGED'] }, patientId: auth.patientId ?? '__none__' };
  const events = await prisma.emergencyEvent.findMany({
    where,
    orderBy: { triggeredAt: 'desc' },
    include: { patient: { select: { id: true, name: true, patientCode: true, phone: true, village: true } } },
  });
  if (auth.role === 'ASHA' && auth.ashaWorkerId) await markInAppDelivered(auth.ashaWorkerId, events.map((e) => e.id));
  const fresh = await prisma.emergencyEvent.findMany({ where: { id: { in: events.map((e) => e.id) } } });
  const byId = new Map(fresh.map((e) => [e.id, e]));
  return events.map((e) => ({ ...toEmergencyDto(byId.get(e.id) ?? e), patient: e.patient }));
}

export async function listHistory(auth: AuthContext, opts: { limit: number; patientId?: string }) {
  const scope =
    auth.role === 'ADMIN'
      ? {}
      : auth.role === 'ASHA'
        ? { patient: { assignedAshaId: auth.ashaWorkerId ?? '__none__' } }
        : { patientId: auth.patientId ?? '__none__' };
  const events = await prisma.emergencyEvent.findMany({
    where: { ...scope, ...(opts.patientId ? { patientId: opts.patientId } : {}) },
    orderBy: { triggeredAt: 'desc' },
    take: opts.limit,
    include: { patient: { select: { id: true, name: true, patientCode: true, village: true } }, _count: { select: { deliveryAttempts: true } } },
  });
  return events.map((e) => ({ ...toEmergencyDto(e), patient: e.patient, attemptCount: e._count.deliveryAttempts }));
}

export async function acknowledgeSos(auth: AuthContext, eventId: string) {
  if (auth.role !== 'ASHA' && auth.role !== 'ADMIN') throw forbidden();
  const ev = await prisma.emergencyEvent.findUnique({ where: { id: eventId }, include: { patient: true } });
  if (!ev) throw notFound('SOS_NOT_FOUND');
  await assertPatientAccess(auth, ev.patientId);
  if (ev.status === 'ACTIVE') {
    await prisma.emergencyEvent.update({ where: { id: eventId }, data: { status: 'ACKNOWLEDGED', acknowledgedAt: new Date(), acknowledgedById: auth.userId } });
    if (auth.ashaWorkerId) await markInAppDelivered(auth.ashaWorkerId, [eventId]);
    await audit(auth, 'SOS_ACKNOWLEDGE', 'EmergencyEvent', eventId);
    if (ev.patient.userId) {
      await notifyUser({
        userId: ev.patient.userId,
        type: 'SOS_UPDATE',
        titleKey: 'notify.sosAckTitle',
        bodyKey: 'notify.sosAckBody',
        params: { name: auth.name },
        data: { emergencyEventId: eventId },
        push: true,
      });
    }
  }
  return getEventWithAttempts(eventId);
}

export async function resolveSos(auth: AuthContext, eventId: string, input: { status: 'RESOLVED' | 'CANCELLED'; resolutionNotes?: string }) {
  const ev = await prisma.emergencyEvent.findUnique({ where: { id: eventId }, include: { patient: true } });
  if (!ev) throw notFound('SOS_NOT_FOUND');
  await assertPatientAccess(auth, ev.patientId);
  if (ev.status === 'RESOLVED' || ev.status === 'CANCELLED') return getEventWithAttempts(eventId);
  if (auth.role === 'MOTHER' && input.status !== 'CANCELLED') throw forbidden('MOTHER_CAN_ONLY_CANCEL');
  await prisma.emergencyEvent.update({
    where: { id: eventId },
    data: {
      status: input.status,
      resolvedAt: new Date(),
      resolvedById: auth.userId,
      resolutionNotes: input.status === 'RESOLVED' ? input.resolutionNotes ?? null : null,
      cancelledReason: input.status === 'CANCELLED' ? input.resolutionNotes ?? null : null,
    },
  });
  if (input.status === 'CANCELLED') {
    await onCancelled(eventId, auth);
  } else {
    await audit(auth, 'SOS_RESOLVE', 'EmergencyEvent', eventId);
    if (ev.patient.userId) {
      await notifyUser({ userId: ev.patient.userId, type: 'SOS_UPDATE', titleKey: 'notify.sosResolvedTitle', bodyKey: 'notify.sosResolvedBody', data: { emergencyEventId: eventId } });
    }
  }
  return getEventWithAttempts(eventId);
}

/** SMS gateway delivery-report webhook: the only path by which an SMS_GATEWAY attempt becomes DELIVERED. */
export async function applyProviderReceipt(providerMessageId: string, delivered: boolean, error?: string) {
  const attempt = await prisma.emergencyDeliveryAttempt.findFirst({ where: { providerMessageId, channel: 'SMS_GATEWAY' } });
  if (!attempt) return false;
  const status = nextDeliveryStatus(attempt.status as DeliveryStatus, delivered ? 'DELIVERED' : 'FAILED');
  await prisma.emergencyDeliveryAttempt.update({ where: { id: attempt.id }, data: { status, lastError: delivered ? null : error ?? 'delivery_failed' } });
  await recomputeAggregates(attempt.emergencyEventId);
  return true;
}
