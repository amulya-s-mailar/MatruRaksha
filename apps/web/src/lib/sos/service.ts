import { Haptics, NotificationType } from '@capacitor/haptics';
import {
  buildSosMessage,
  EMERGENCY_NUMBER,
  isValidIndianMobile,
  maskPhone,
  nextDeliveryStatus,
  normalizePhone,
  type AshaWorkerDto,
  type DeliveryAttemptDto,
  type DeliveryStatus,
  type EmergencyEventDto,
  type EmergencyType,
  type FamilyContactDto,
  type PatientDto,
} from '@matruraksha/shared';
import { api } from '../api';
import { useSession } from '../auth/session';
import { db } from '../db';
import { nowIso, uuid } from '../ids';
import { getLocation, type Fix } from '../location';
import { isOnline } from '../network';
import { isNative } from '../platform';
import { invalidateLocal } from '../queryClient';
import { useSettings } from '../settings';
import { getRecord, listRecords, putServerRecord, saveLocal } from '../store/records';
import { syncNow } from '../sync/engine';
import { MatruSos, type SmsStatusEvent } from './native';

export type LocalEvent = Partial<EmergencyEventDto> & {
  id: string;
  patientId: string;
  emergencyType: EmergencyType;
  triggeredAt: string;
  status: EmergencyEventDto['status'];
  internetAvailable: boolean;
};
export type LocalAttempt = Partial<DeliveryAttemptDto> & {
  id: string;
  emergencyEventId: string;
  channel: DeliveryAttemptDto['channel'];
  recipientType: DeliveryAttemptDto['recipientType'];
  status: DeliveryStatus;
  attemptCount: number;
  origin: 'DEVICE' | 'SERVER';
  createdAt: string;
};

interface Recipient {
  ref: string;
  type: 'FAMILY' | 'ASHA';
  phone: string;
  name: string;
}

export async function sosContext(patientId: string) {
  const patient = (await getRecord<PatientDto>('patient', patientId))?.data ?? null;
  const contacts = (await listRecords<FamilyContactDto>('familyContact', { patientId })).map((r) => r.data);
  const asha = patient?.assignedAshaId ? ((await getRecord<AshaWorkerDto>('ashaWorker', patient.assignedAshaId))?.data ?? null) : null;
  const recipients: Recipient[] = contacts.filter((c) => c.notifyOnSos).map((c) => ({ ref: c.id, type: 'FAMILY' as const, phone: c.phone, name: c.name }));
  if (asha) recipients.push({ ref: `asha:${asha.id}`, type: 'ASHA', phone: asha.phone, name: asha.name });
  return { patient, contacts, asha, recipients };
}

async function saveAttempt(a: LocalAttempt) {
  await saveLocal('emergencyDeliveryAttempt', a);
}

async function updateAttempt(id: string, status: DeliveryStatus, patch: Partial<LocalAttempt> = {}) {
  const rec = await getRecord<LocalAttempt>('emergencyDeliveryAttempt', id);
  if (!rec) return;
  await saveAttempt({ ...rec.data, ...patch, status: nextDeliveryStatus(rec.data.status, status) });
}

let listenerReady = false;
async function ensureNativeListener() {
  if (listenerReady || !isNative()) return;
  listenerReady = true;
  await MatruSos.addListener('smsStatus', (e: SmsStatusEvent) => {
    void (async () => {
      await updateAttempt(e.attemptId, e.status, { attemptCount: e.attemptCount, lastError: e.error ?? null });
      await db().flush();
      await invalidateLocal();
      if (isOnline()) void syncNow();
    })();
  });
}

export async function smsCapability(): Promise<{ direct: boolean; permission: 'granted' | 'denied' | 'prompt' }> {
  if (!isNative()) return { direct: false, permission: 'denied' };
  try {
    const c = await MatruSos.getCapabilities();
    return { direct: c.telephony && c.smsPermission === 'granted', permission: c.smsPermission };
  } catch {
    return { direct: false, permission: 'denied' };
  }
}

/**
 * EMERGENCY SOS. Order of operations matters:
 *  1. The event is written to the local database (and flushed) BEFORE any network or SMS attempt.
 *  2. Location is captured with a hard 10 s cap — it never blocks the alert for longer.
 *  3. Every available channel is tried independently: device SMS (native), server (push/in-app/SMS gateway),
 *     and the sync outbox guarantees the server receives it whenever connectivity returns.
 * Returns the event id immediately after step 1.
 */
export async function triggerSos(patientId: string, emergencyType: EmergencyType = 'GENERAL'): Promise<string> {
  const id = uuid();
  const online = isOnline();
  const event: LocalEvent = { id, patientId, emergencyType, triggeredAt: nowIso(), status: 'ACTIVE', internetAvailable: online, latitude: null, longitude: null, locationAccuracy: null, locationAt: null };
  await saveLocal('emergencyEvent', event);
  await db().flush();
  void Haptics.notification({ type: NotificationType.Error }).catch(() => undefined);
  void runSosChannels(event);
  await invalidateLocal();
  return id;
}

async function runSosChannels(event: LocalEvent) {
  await ensureNativeListener();
  const ctx = await sosContext(event.patientId);
  const fix: Fix | null = await getLocation(10_000);
  if (fix) {
    Object.assign(event, { latitude: fix.latitude, longitude: fix.longitude, locationAccuracy: fix.accuracy, locationAt: fix.at });
    const current = await getRecord<LocalEvent>('emergencyEvent', event.id);
    await saveLocal('emergencyEvent', { ...(current?.data ?? event), latitude: fix.latitude, longitude: fix.longitude, locationAccuracy: fix.accuracy, locationAt: fix.at });
    await invalidateLocal();
  }

  const message = buildSosMessage({
    patientCode: ctx.patient?.patientCode ?? 'MR-UNKNOWN',
    patientName: ctx.patient?.name ?? useSession.getState().user?.name ?? 'Registered patient',
    latitude: event.latitude,
    longitude: event.longitude,
    accuracyMeters: event.locationAccuracy,
    triggeredAt: event.triggeredAt,
    ashaCode: ctx.asha?.ashaCode ?? null,
  });

  // Channel A: SMS from this phone (Android, permission granted, patient consented).
  const online = isOnline();
  const smsAllowed = ctx.patient?.consentSms !== false;
  const sms = await smsCapability();
  const deviceAttempts: LocalAttempt[] = [];
  if (smsAllowed && sms.direct && (!online || useSettings.getState().deviceSmsParallel)) {
    const recipients = [];
    for (const r of ctx.recipients) {
      const valid = isValidIndianMobile(r.phone);
      const a: LocalAttempt = {
        id: uuid(), emergencyEventId: event.id, channel: 'SMS_DEVICE', recipientType: r.type, recipientRef: r.ref, recipientPhoneMasked: maskPhone(r.phone),
        status: valid ? 'QUEUED' : 'FAILED', lastError: valid ? null : 'invalid_number', attemptCount: 0, origin: 'DEVICE', createdAt: nowIso(),
      };
      await saveAttempt(a);
      deviceAttempts.push(a);
      if (valid) recipients.push({ attemptId: a.id, phone: `+91${normalizePhone(r.phone)}` });
    }
    if (recipients.length) {
      try {
        await MatruSos.sendSos({ eventId: event.id, message, recipients, maxRetries: 3 });
      } catch (e) {
        for (const r of recipients) await updateAttempt(r.attemptId, 'FAILED', { lastError: e instanceof Error ? e.message.slice(0, 120) : 'native_error' });
      }
    }
    await db().flush();
  }

  // Channel B: server (in-app alert to ASHA, push, SMS gateway). Idempotent — the outbox retries on failure.
  if (online && useSession.getState().token) {
    try {
      const current = (await getRecord<LocalEvent>('emergencyEvent', event.id))?.data ?? event;
      const attempts = (await listRecords<LocalAttempt>('emergencyDeliveryAttempt', { parentId: event.id })).map((r) => r.data).filter((a) => a.origin === 'DEVICE');
      const res = await api<{ event: EmergencyEventDto; attempts: DeliveryAttemptDto[] }>('/api/sos/trigger', { method: 'POST', body: { event: current, deviceAttempts: attempts }, timeoutMs: 12_000 });
      const stillPending = await db().query<{ n: number }>(`SELECT COUNT(*) AS n FROM outbox WHERE entity = 'emergencyEvent' AND entity_id = ?`, [event.id]);
      if ((stillPending[0]?.n ?? 0) > 0) await db().exec(`DELETE FROM outbox WHERE entity = 'emergencyEvent' AND entity_id = ? AND status = 'pending'`, [event.id]);
      await putServerRecord('emergencyEvent', res.event as never);
      for (const a of res.attempts) if (a.origin === 'SERVER') await putServerRecord('emergencyDeliveryAttempt', a as never);
    } catch {
      /* stays queued in the outbox */
    }
  }
  await db().flush();
  await invalidateLocal();
  void syncNow({ force: true });
}

export async function callEmergency(eventId?: string, number = EMERGENCY_NUMBER) {
  if (eventId) {
    await saveAttempt({ id: uuid(), emergencyEventId: eventId, channel: 'CALL_108', recipientType: 'EMERGENCY_SERVICE', recipientRef: number, status: 'ATTEMPTED', attemptCount: 1, origin: 'DEVICE', createdAt: nowIso() });
    await invalidateLocal();
  }
  await dial(number);
}

export async function dial(number: string) {
  if (isNative()) {
    try {
      await MatruSos.dial({ number });
      return;
    } catch {
      /* fall through */
    }
  }
  window.location.href = `tel:${number}`;
}

/** Fallback when direct SMS is unavailable: opens the SMS app with the message prefilled. Status can only be ATTEMPTED. */
export async function openSmsComposer(eventId: string) {
  const ev = (await getRecord<LocalEvent>('emergencyEvent', eventId))?.data;
  if (!ev) return;
  const ctx = await sosContext(ev.patientId);
  const message = buildSosMessage({
    patientCode: ctx.patient?.patientCode ?? 'MR-UNKNOWN',
    patientName: ctx.patient?.name ?? 'Registered patient',
    latitude: ev.latitude,
    longitude: ev.longitude,
    accuracyMeters: ev.locationAccuracy,
    triggeredAt: ev.triggeredAt,
    ashaCode: ctx.asha?.ashaCode ?? null,
  });
  const phones = ctx.recipients.map((r) => normalizePhone(r.phone)).filter((p) => isValidIndianMobile(p));
  for (const r of ctx.recipients.filter((x) => isValidIndianMobile(x.phone))) {
    await saveAttempt({ id: uuid(), emergencyEventId: eventId, channel: 'SMS_COMPOSER', recipientType: r.type, recipientRef: r.ref, recipientPhoneMasked: maskPhone(r.phone), status: 'ATTEMPTED', attemptCount: 1, origin: 'DEVICE', createdAt: nowIso() });
  }
  await invalidateLocal();
  if (isNative()) {
    try {
      await MatruSos.openSmsComposer({ phones, message });
      return;
    } catch {
      /* fall through */
    }
  }
  window.location.href = `sms:${phones.join(',')}?body=${encodeURIComponent(message)}`;
}

/** Re-sends device SMS for failed attempts. */
export async function retryFailed(eventId: string) {
  const ev = (await getRecord<LocalEvent>('emergencyEvent', eventId))?.data;
  if (!ev) return;
  const ctx = await sosContext(ev.patientId);
  const failed = (await listRecords<LocalAttempt>('emergencyDeliveryAttempt', { parentId: eventId })).map((r) => r.data).filter((a) => a.channel === 'SMS_DEVICE' && a.status === 'FAILED' && a.lastError !== 'invalid_number');
  const recipients = failed
    .map((a) => ({ attemptId: a.id, phone: ctx.recipients.find((r) => r.ref === a.recipientRef)?.phone }))
    .filter((r): r is { attemptId: string; phone: string } => !!r.phone)
    .map((r) => ({ ...r, phone: `+91${normalizePhone(r.phone)}` }));
  if (recipients.length && (await smsCapability()).direct) {
    await ensureNativeListener();
    const message = buildSosMessage({ patientCode: ctx.patient?.patientCode ?? 'MR-UNKNOWN', patientName: ctx.patient?.name ?? 'Registered patient', latitude: ev.latitude, longitude: ev.longitude, accuracyMeters: ev.locationAccuracy, triggeredAt: ev.triggeredAt, ashaCode: ctx.asha?.ashaCode ?? null });
    await MatruSos.sendSos({ eventId, message, recipients, maxRetries: 3 });
  }
  void syncNow({ force: true });
}

export async function cancelSos(eventId: string, reason: string) {
  const rec = await getRecord<LocalEvent>('emergencyEvent', eventId);
  if (!rec) return;
  await saveLocal('emergencyEvent', { ...rec.data, status: 'CANCELLED', cancelledReason: reason, resolvedAt: nowIso() });
  if (isNative()) void MatruSos.stopSos({ eventId }).catch(() => undefined);
  await db().flush();
  await invalidateLocal();
  void syncNow({ force: true });
}

/** After an app restart, pull SMS results the native service recorded while JS was not running. */
export async function reconcileNativeSos() {
  if (!isNative()) return;
  await ensureNativeListener();
  const events = (await listRecords<LocalEvent>('emergencyEvent', { limit: 10 })).filter((e) => e.data.status === 'ACTIVE' || e.data.status === 'ACKNOWLEDGED');
  for (const e of events) {
    try {
      const { attempts } = await MatruSos.getSosStatus({ eventId: e.id });
      for (const a of attempts) await updateAttempt(a.attemptId, a.status, { attemptCount: a.attemptCount, lastError: a.error ?? null });
    } catch {
      /* ignore */
    }
  }
  await invalidateLocal();
}
