import { randomUUID } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/database/prisma';
import { runDeliveryRetries } from '../src/modules/sos/service';
import { NoSmsProvider, setSmsProvider, type SmsProvider } from '../src/services/providers/sms';
import { api, bearer, checkinBody, makeWorld, sosEvent } from './helpers';

type World = Awaited<ReturnType<typeof makeWorld>>;
let w: World;

beforeAll(async () => {
  w = await makeWorld();
});
afterEach(() => setSmsProvider(new NoSmsProvider()));

describe('authentication', () => {
  it('registers a mother with consent, auto-creates patient + pregnancy, then logs in', async () => {
    const phone = `98${String(Date.now()).slice(-8)}`;
    const reg = await api().post('/api/auth/register').send({
      role: 'MOTHER', name: 'New Mother', phone, password: 'Secret@123', village: 'V1', district: 'D1', lmpDate: '2026-06-01', consentDataProcessing: true, consentSms: true,
    });
    expect(reg.status).toBe(201);
    expect(reg.body.user.patientId).toBeTruthy();
    const preg = await prisma.pregnancy.findFirst({ where: { patientId: reg.body.user.patientId } });
    expect(preg?.eddDate).toBe('2027-03-08');
    const login = await api().post('/api/auth/login').send({ phone, password: 'Secret@123' });
    expect(login.status).toBe(200);
    const me = await api().get('/api/auth/me').set(bearer(login.body.token));
    expect(me.body.user.role).toBe('MOTHER');
  });

  it('rejects registration without consent and with invalid phone', async () => {
    const r = await api().post('/api/auth/register').send({ role: 'MOTHER', name: 'X Y', phone: '12345', password: 'Secret@123', village: 'V1', district: 'D1' });
    expect(r.status).toBe(400);
    const paths = r.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['phone', 'consentDataProcessing']));
  });

  it('stores passwords hashed, never in plain text', async () => {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: w.mother1.user.id } });
    expect(u.passwordHash).not.toContain('Password@1');
    expect(u.passwordHash.startsWith('$2')).toBe(true);
  });

  it('rejects wrong password and unauthenticated requests', async () => {
    expect((await api().post('/api/auth/login').send({ phone: w.mother1.user.phone, password: 'wrong-pass' })).status).toBe(401);
    expect((await api().get('/api/patients')).status).toBe(401);
    expect((await api().get('/api/patients').set(bearer('garbage'))).status).toBe(401);
  });

  it('ASHA self-registration is PENDING until approved by admin', async () => {
    const phone = `97${String(Date.now()).slice(-8)}`;
    const reg = await api().post('/api/auth/register').send({ role: 'ASHA', name: 'New Asha', phone, password: 'Secret@123', village: 'V9', district: 'D1' });
    expect(reg.body.status).toBe('PENDING');
    const blocked = await api().post('/api/auth/login').send({ phone, password: 'Secret@123' });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('ACCOUNT_PENDING');
    const ok = await api().put(`/api/admin/users/${reg.body.user.id}/status`).set(bearer(w.admin.token)).send({ status: 'ACTIVE' });
    expect(ok.status).toBe(200);
    expect((await api().post('/api/auth/login').send({ phone, password: 'Secret@123' })).status).toBe(200);
  });

  it('logout revokes the session', async () => {
    const login = await api().post('/api/auth/login').send({ phone: w.mother2.user.phone, password: 'Password@1' });
    const t = login.body.token;
    expect((await api().post('/api/auth/logout').set(bearer(t))).status).toBe(200);
    const after = await api().get('/api/auth/me').set(bearer(t));
    expect(after.status).toBe(401);
    expect(after.body.error.code).toBe('SESSION_EXPIRED');
  });
});

describe('authorization (scenario 9: a mother cannot access another patient)', () => {
  it('mother sees only her own patient record', async () => {
    const list = await api().get('/api/patients').set(bearer(w.mother1.token));
    expect(list.body.patients.map((p: { id: string }) => p.id)).toEqual([w.mother1.patientId]);
    expect((await api().get(`/api/patients/${w.mother2.patientId}`).set(bearer(w.mother1.token))).status).toBe(404);
    expect((await api().get(`/api/checkins/${w.mother2.patientId}/history`).set(bearer(w.mother1.token))).status).toBe(404);
    expect((await api().get(`/api/risk/${w.mother2.patientId}`).set(bearer(w.mother1.token))).status).toBe(404);
  });

  it('mother cannot submit a check-in or SOS for another patient', async () => {
    expect((await api().post('/api/checkins').set(bearer(w.mother1.token)).send(checkinBody(w.mother2.patientId, []))).status).toBe(404);
    expect((await api().post('/api/sos/trigger').set(bearer(w.mother1.token)).send({ event: sosEvent(w.mother2.patientId) })).status).toBe(404);
  });

  it('ASHA cannot access another ASHA’s patients', async () => {
    const list = await api().get('/api/asha/patients').set(bearer(w.asha1.token));
    const ids = list.body.patients.map((p: { id: string }) => p.id);
    expect(ids).toContain(w.mother1.patientId);
    expect(ids).not.toContain(w.mother2.patientId);
    expect((await api().get(`/api/patients/${w.mother2.patientId}`).set(bearer(w.asha1.token))).status).toBe(404);
  });

  it('role checks: mother cannot use admin or ASHA APIs', async () => {
    expect((await api().get('/api/admin/stats').set(bearer(w.mother1.token))).status).toBe(403);
    expect((await api().get('/api/asha/dashboard').set(bearer(w.mother1.token))).status).toBe(403);
  });

  it('sync pull never returns other patients’ records', async () => {
    const pull = await api().get('/api/sync/pull').set(bearer(w.mother1.token));
    const patientIds = new Set([...pull.body.records.patient, ...pull.body.records.familyContact].map((r: { id: string; patientId?: string }) => r.patientId ?? r.id));
    expect([...patientIds]).toEqual([w.mother1.patientId]);
  });

  it('sync push for another patient is rejected', async () => {
    const id = randomUUID();
    const res = await api().post('/api/sync/push').set(bearer(w.mother1.token)).send({
      deviceId: 'device-test-1',
      ops: [{ opId: randomUUID(), entity: 'familyContact', op: 'upsert', entityId: id, baseUpdatedAt: null, clientCreatedAt: new Date().toISOString(), payload: { id, patientId: w.mother2.patientId, name: 'Intruder', relation: 'OTHER', phone: '9876543210', isPrimary: false, notifyOnSos: true } }],
    });
    expect(res.body.results[0].status).toBe('REJECTED');
  });
});

describe('check-ins and risk (scenarios 1, 3, 4)', () => {
  it('scenario 1: online check-in is stored with a GREEN assessment and the no-signs disclaimer semantics', async () => {
    const body = checkinBody(w.mother1.patientId, [['FEVER', false], ['VAGINAL_BLEEDING', false]], { medicinesTaken: true });
    const res = await api().post('/api/checkins').set(bearer(w.mother1.token)).send(body);
    expect(res.status).toBe(201);
    expect(res.body.checkin.risk.level).toBe('GREEN');
    expect(res.body.checkin.risk.reasons).toContain('risk.reason.NONE_REPORTED');
    expect(res.body.checkin.risk.escalationStatus).toBe('NOT_REQUIRED');
  });

  it('scenario 4: a danger sign produces RED, escalates and notifies the assigned ASHA', async () => {
    const before = await prisma.notification.count({ where: { userId: w.asha1.user.id, type: 'RISK_RED' } });
    const res = await api().post('/api/checkins').set(bearer(w.mother1.token)).send(checkinBody(w.mother1.patientId, [['VAGINAL_BLEEDING', true]]));
    expect(res.body.checkin.risk.level).toBe('RED');
    expect(res.body.checkin.risk.recommendedAction).toBe('risk.action.RED');
    expect(res.body.checkin.risk.escalationStatus).toBe('NOTIFIED');
    expect(await prisma.notification.count({ where: { userId: w.asha1.user.id, type: 'RISK_RED' } })).toBe(before + 1);
    const p = await prisma.patient.findUniqueOrThrow({ where: { id: w.mother1.patientId } });
    expect(p.latestRiskLevel).toBe('RED');
    // Notification text must not leak symptoms (it may appear on a lock screen).
    const n = await prisma.notification.findFirstOrThrow({ where: { userId: w.asha1.user.id, type: 'RISK_RED' }, orderBy: { createdAt: 'desc' } });
    expect(`${n.title} ${n.body}`).not.toMatch(/bleed|ರಕ್ತಸ್ರಾವ/i);
  });

  it('high BP observation is stored as a normalised observation and classified', async () => {
    const res = await api().post('/api/checkins').set(bearer(w.mother1.token)).send(checkinBody(w.mother1.patientId, [], { observations: { bpSystolic: 162, bpDiastolic: 100 } }));
    expect(res.body.checkin.risk.level).toBe('RED');
    expect(res.body.checkin.observations.bpSystolic).toBe(162);
    const obs = await prisma.healthObservation.findMany({ where: { checkinId: res.body.checkin.id } });
    expect(obs.map((o) => o.type).sort()).toEqual(['BP_DIASTOLIC', 'BP_SYSTOLIC']);
  });

  it('scenario 3: an offline check-in pushed via sync is stored once (duplicate prevention)', async () => {
    const body = checkinBody(w.mother1.patientId, [['FEVER', true]], { recordedAt: new Date(Date.now() - 3600_000).toISOString() });
    const op = { opId: randomUUID(), entity: 'checkin', op: 'upsert', entityId: body.id, baseUpdatedAt: null, clientCreatedAt: body.recordedAt, payload: body };
    const first = await api().post('/api/sync/push').set(bearer(w.mother1.token)).send({ deviceId: 'device-1', ops: [op] });
    expect(first.body.results[0].status).toBe('APPLIED');
    expect(first.body.results[0].serverRecord.risk.level).toBe('YELLOW');
    // Same op re-sent (lost response) → DUPLICATE; a new op with the same record id → DUPLICATE.
    const again = await api().post('/api/sync/push').set(bearer(w.mother1.token)).send({ deviceId: 'device-1', ops: [op] });
    expect(again.body.results[0].status).toBe('DUPLICATE');
    const newOp = await api().post('/api/sync/push').set(bearer(w.mother1.token)).send({ deviceId: 'device-1', ops: [{ ...op, opId: randomUUID() }] });
    expect(newOp.body.results[0].status).toBe('DUPLICATE');
    expect(await prisma.healthCheckin.count({ where: { id: body.id } })).toBe(1);
  });

  it('an old offline check-in does not overwrite a newer latest risk level', async () => {
    await api().post('/api/checkins').set(bearer(w.mother1.token)).send(checkinBody(w.mother1.patientId, [['CONVULSIONS', true]]));
    const old = checkinBody(w.mother1.patientId, [], { recordedAt: new Date(Date.now() - 5 * 86400_000).toISOString() });
    await api().post('/api/checkins').set(bearer(w.mother1.token)).send(old);
    expect((await prisma.patient.findUniqueOrThrow({ where: { id: w.mother1.patientId } })).latestRiskLevel).toBe('RED');
  });

  it('POST /api/risk/assess is stateless', async () => {
    const res = await api().post('/api/risk/assess').set(bearer(w.mother1.token)).send({ symptoms: { BLURRED_VISION: true } });
    expect(res.body.result.level).toBe('RED');
    expect(res.body.result.assessedAt).toBeTruthy();
  });
});

describe('sync conflicts', () => {
  it('detects a stale edit and preserves both versions instead of overwriting', async () => {
    const id = randomUUID();
    const base = { id, patientId: w.mother1.patientId, name: 'Contact A', relation: 'MOTHER', phone: '9876500002', isPrimary: false, notifyOnSos: true };
    const create = await api().post('/api/sync/push').set(bearer(w.mother1.token)).send({
      deviceId: 'device-1', ops: [{ opId: randomUUID(), entity: 'familyContact', op: 'upsert', entityId: id, baseUpdatedAt: null, clientCreatedAt: new Date().toISOString(), payload: base }],
    });
    const v1 = create.body.results[0].serverRecord.updatedAt;
    // ASHA edits on her device (based on v1) → applied.
    const ashaEdit = await api().post('/api/sync/push').set(bearer(w.asha1.token)).send({
      deviceId: 'device-asha', ops: [{ opId: randomUUID(), entity: 'familyContact', op: 'upsert', entityId: id, baseUpdatedAt: v1, clientCreatedAt: new Date().toISOString(), payload: { ...base, name: 'Contact A (by ASHA)' } }],
    });
    expect(ashaEdit.body.results[0].status).toBe('APPLIED');
    // Mother's offline edit was also based on v1 → CONFLICT; server keeps ASHA's version.
    const conflictOp = { opId: randomUUID(), entity: 'familyContact', op: 'upsert', entityId: id, baseUpdatedAt: v1, clientCreatedAt: new Date().toISOString(), payload: { ...base, name: 'Contact A (by mother)' } };
    const stale = await api().post('/api/sync/push').set(bearer(w.mother1.token)).send({ deviceId: 'device-1', ops: [conflictOp] });
    expect(stale.body.results[0].status).toBe('CONFLICT');
    expect(stale.body.results[0].serverRecord.name).toBe('Contact A (by ASHA)');
    const row = await prisma.familyContact.findUniqueOrThrow({ where: { id } });
    expect(row.name).toBe('Contact A (by ASHA)');
    const q = await prisma.syncQueue.findUniqueOrThrow({ where: { id: conflictOp.opId } });
    expect(q.status).toBe('CONFLICT');
    expect(JSON.parse(q.payload).name).toBe('Contact A (by mother)');
  });

  it('mother cannot write ASHA-only clinical records', async () => {
    const id = randomUUID();
    const res = await api().post('/api/sync/push').set(bearer(w.mother1.token)).send({
      deviceId: 'device-1', ops: [{ opId: randomUUID(), entity: 'ancVisit', op: 'upsert', entityId: id, baseUpdatedAt: null, clientCreatedAt: new Date().toISOString(), payload: { id, patientId: w.mother1.patientId, visitNumber: 3, status: 'COMPLETED' } }],
    });
    expect(res.body.results[0]).toMatchObject({ status: 'REJECTED', error: 'ROLE_NOT_ALLOWED' });
  });
});

describe('SOS (scenarios 5–8)', () => {
  it('scenario 6/8: SOS is stored, ASHA gets an in-app alert, and nothing is marked delivered without confirmation', async () => {
    const event = sosEvent(w.mother1.patientId);
    const res = await api().post('/api/sos/trigger').set(bearer(w.mother1.token)).send({ event });
    expect(res.status).toBe(201);
    expect(res.body.event).toMatchObject({ id: event.id, status: 'ACTIVE', assignedAshaId: w.asha1.ashaId });
    const byChannel = (c: string) => res.body.attempts.filter((a: { channel: string }) => a.channel === c);
    expect(byChannel('IN_APP')[0].status).toBe('QUEUED');
    // No push device registered → honest FAILED, not "sent".
    expect(byChannel('PUSH')[0]).toMatchObject({ status: 'FAILED', lastError: 'no_registered_device' });
    // SMS provider not configured (dev fallback) → FAILED, never SENT.
    expect(byChannel('SMS_GATEWAY').length).toBeGreaterThan(0);
    for (const a of byChannel('SMS_GATEWAY')) expect(a).toMatchObject({ status: 'FAILED', lastError: 'sms_provider_not_configured' });
    expect(res.body.attempts.some((a: { status: string }) => a.status === 'DELIVERED')).toBe(false);
    // SMS attempt records store only masked numbers.
    expect(byChannel('SMS_GATEWAY')[0].recipientPhoneMasked).toMatch(/^\d{2}x+\d{2}$/);

    // ASHA fetches active alerts → in-app attempt becomes DELIVERED (receipt confirmed by her device).
    const active = await api().get('/api/sos/active').set(bearer(w.asha1.token));
    expect(active.body.events.map((e: { id: string }) => e.id)).toContain(event.id);
    const after = await api().get(`/api/sos/${event.id}`).set(bearer(w.asha1.token));
    expect(after.body.attempts.find((a: { channel: string }) => a.channel === 'IN_APP').status).toBe('DELIVERED');
    expect(after.body.event.pushStatus).toBe('DELIVERED');
    expect(await prisma.notification.count({ where: { userId: w.asha1.user.id, type: 'SOS_ALERT', data: { contains: event.id } } })).toBe(1);

    // Another ASHA does not see it.
    const other = await api().get('/api/sos/active').set(bearer(w.asha2.token));
    expect(other.body.events.map((e: { id: string }) => e.id)).not.toContain(event.id);
    expect((await api().get(`/api/sos/${event.id}`).set(bearer(w.asha2.token))).status).toBe(404);
  });

  it('scenario 5: an SOS created offline arrives via sync with its device attempts, and re-sending is idempotent', async () => {
    const event = sosEvent(w.mother1.patientId, { internetAvailable: false, latitude: null, longitude: null, locationAt: null });
    const attempt = {
      id: randomUUID(), emergencyEventId: event.id, channel: 'SMS_DEVICE', recipientType: 'FAMILY', recipientRef: 'contact-x', recipientPhoneMasked: '98xxxxxx01',
      status: 'SENT_TO_PROVIDER', attemptCount: 1, origin: 'DEVICE',
    };
    const push = await api().post('/api/sync/push').set(bearer(w.mother1.token)).send({
      deviceId: 'device-1',
      ops: [
        { opId: randomUUID(), entity: 'emergencyEvent', op: 'upsert', entityId: event.id, baseUpdatedAt: null, clientCreatedAt: event.triggeredAt, payload: event },
        { opId: randomUUID(), entity: 'emergencyDeliveryAttempt', op: 'upsert', entityId: attempt.id, baseUpdatedAt: null, clientCreatedAt: event.triggeredAt, payload: attempt },
      ],
    });
    expect(push.body.results.map((r: { status: string }) => r.status)).toEqual(['APPLIED', 'APPLIED']);
    const stored = await prisma.emergencyEvent.findUniqueOrThrow({ where: { id: event.id } });
    expect(stored.internetAvailable).toBe(false);
    expect(stored.smsStatus).toBe('SENT_TO_PROVIDER');
    // Device later reports the carrier delivery receipt; a late "ATTEMPTED" must not regress it.
    await api().post('/api/sos/trigger').set(bearer(w.mother1.token)).send({ event, deviceAttempts: [{ ...attempt, status: 'DELIVERED' }] });
    await api().post('/api/sos/trigger').set(bearer(w.mother1.token)).send({ event, deviceAttempts: [{ ...attempt, status: 'ATTEMPTED' }] });
    const a = await prisma.emergencyDeliveryAttempt.findUniqueOrThrow({ where: { id: attempt.id } });
    expect(a.status).toBe('DELIVERED');
    expect(await prisma.emergencyEvent.count({ where: { id: event.id } })).toBe(1);
  });

  it('scenario 7: a failed SMS gateway send is retried by the worker and succeeds', async () => {
    let calls = 0;
    const flaky: SmsProvider = {
      name: 'flaky',
      configured: true,
      async send() {
        calls++;
        if (calls <= 2) throw new Error('gateway_timeout'); // first attempt for each recipient fails
        return { accepted: true, providerMessageId: `msg-${calls}` };
      },
    };
    setSmsProvider(flaky);
    const event = sosEvent(w.mother1.patientId);
    const res = await api().post('/api/sos/trigger').set(bearer(w.mother1.token)).send({ event });
    const sms = res.body.attempts.filter((a: { channel: string }) => a.channel === 'SMS_GATEWAY');
    expect(sms.length).toBeGreaterThanOrEqual(2);
    expect(sms.filter((a: { status: string }) => a.status === 'FAILED').length).toBeGreaterThanOrEqual(1);
    const failed = await prisma.emergencyDeliveryAttempt.findMany({ where: { emergencyEventId: event.id, channel: 'SMS_GATEWAY', status: 'FAILED' } });
    expect(failed.every((f) => f.nextRetryAt !== null)).toBe(true);

    const retried = await runDeliveryRetries(new Date(Date.now() + 10 * 60_000));
    expect(retried).toBe(failed.length);
    const after = await prisma.emergencyDeliveryAttempt.findMany({ where: { emergencyEventId: event.id, channel: 'SMS_GATEWAY' } });
    expect(after.every((a) => a.status === 'SENT_TO_PROVIDER')).toBe(true);
    expect(after.some((a) => a.attemptCount === 2)).toBe(true);
    // Accepted by provider is still not "delivered".
    expect((await prisma.emergencyEvent.findUniqueOrThrow({ where: { id: event.id } })).smsStatus).toBe('SENT_TO_PROVIDER');
  });

  it('SMS is not sent without the patient’s SMS consent', async () => {
    await prisma.patient.update({ where: { id: w.mother2.patientId }, data: { consentSms: false } });
    const event = sosEvent(w.mother2.patientId);
    const res = await api().post('/api/sos/trigger').set(bearer(w.mother2.token)).send({ event });
    expect(res.body.attempts.filter((a: { channel: string }) => a.channel === 'SMS_GATEWAY')).toHaveLength(0);
    await prisma.patient.update({ where: { id: w.mother2.patientId }, data: { consentSms: true } });
  });

  it('acknowledge → resolve lifecycle; mother may only cancel', async () => {
    const event = sosEvent(w.mother1.patientId);
    await api().post('/api/sos/trigger').set(bearer(w.mother1.token)).send({ event });
    expect((await api().post(`/api/sos/${event.id}/resolve`).set(bearer(w.mother1.token)).send({ status: 'RESOLVED' })).status).toBe(403);
    const ack = await api().post(`/api/sos/${event.id}/acknowledge`).set(bearer(w.asha1.token));
    expect(ack.body.event.status).toBe('ACKNOWLEDGED');
    expect(await prisma.notification.count({ where: { userId: w.mother1.user.id, type: 'SOS_UPDATE' } })).toBeGreaterThan(0);
    const res = await api().post(`/api/sos/${event.id}/resolve`).set(bearer(w.asha1.token)).send({ status: 'RESOLVED', resolutionNotes: 'Reached PHC' });
    expect(res.body.event).toMatchObject({ status: 'RESOLVED', resolutionNotes: 'Reached PHC' });
    const hist = await api().get('/api/sos/history').set(bearer(w.mother1.token));
    expect(hist.body.events.map((e: { id: string }) => e.id)).toContain(event.id);
  });

  it('mother cancelling via sync notifies the ASHA', async () => {
    const event = sosEvent(w.mother1.patientId);
    await api().post('/api/sos/trigger').set(bearer(w.mother1.token)).send({ event });
    await api().post('/api/sync/push').set(bearer(w.mother1.token)).send({
      deviceId: 'device-1',
      ops: [{ opId: randomUUID(), entity: 'emergencyEvent', op: 'upsert', entityId: event.id, baseUpdatedAt: null, clientCreatedAt: new Date().toISOString(), payload: { ...event, status: 'CANCELLED', cancelledReason: 'Safe' } }],
    });
    const ev = await prisma.emergencyEvent.findUniqueOrThrow({ where: { id: event.id } });
    expect(ev.status).toBe('CANCELLED');
    expect(await prisma.notification.count({ where: { userId: w.asha1.user.id, type: 'SOS_UPDATE', data: { contains: event.id } } })).toBe(1);
  });

  it('SMS delivery receipts require the webhook secret', async () => {
    const r = await api().post('/api/sos/provider/sms-receipt').send({ id: 'x', delivered: true });
    expect(r.status).toBe(401);
  });
});

describe('admin, hospitals, reminders, audit', () => {
  it('admin stats are computed from records and assignment notifies the ASHA', async () => {
    const stats = await api().get('/api/admin/stats').set(bearer(w.admin.token));
    expect(stats.status).toBe(200);
    expect(stats.body.totals.patients).toBeGreaterThanOrEqual(2);
    const assign = await api().put(`/api/admin/patients/${w.mother2.patientId}/assign`).set(bearer(w.admin.token)).send({ ashaId: w.asha1.ashaId });
    expect(assign.body.patient.assignedAshaId).toBe(w.asha1.ashaId);
    expect(await prisma.notification.count({ where: { userId: w.asha1.user.id, type: 'ASSIGNMENT' } })).toBeGreaterThan(0);
    await api().put(`/api/admin/patients/${w.mother2.patientId}/assign`).set(bearer(w.admin.token)).send({ ashaId: w.asha2.ashaId });
  });

  it('hospitals: admin creates, nearby sorts by distance', async () => {
    const mk = (name: string, lat: number) => api().post('/api/hospitals').set(bearer(w.admin.token)).send({ name, type: 'PHC', district: 'D1', latitude: lat, longitude: 76.6 });
    await mk('Far Test PHC', 13.5);
    await mk('Near Test PHC', 12.31);
    const near = await api().get('/api/hospitals/nearby?lat=12.3&lng=76.6&limit=50').set(bearer(w.mother1.token));
    const names = near.body.hospitals.map((h: { name: string }) => h.name);
    expect(names.indexOf('Near Test PHC')).toBeLessThan(names.indexOf('Far Test PHC'));
    expect((await api().post('/api/hospitals').set(bearer(w.asha1.token)).send({})).status).toBe(403);
  });

  it('reminders CRUD scoped to patient', async () => {
    const id = randomUUID();
    const body = { id, patientId: w.mother1.patientId, type: 'IFA', title: 'IFA', scheduleType: 'DAILY', timeOfDay: '08:00', startDate: '2026-12-01', nextDueAt: new Date().toISOString(), status: 'ACTIVE' };
    expect((await api().post('/api/reminders').set(bearer(w.mother1.token)).send(body)).status).toBe(201);
    const upd = await api().put(`/api/reminders/${id}`).set(bearer(w.mother1.token)).send({ ...body, status: 'PAUSED' });
    expect(upd.body.reminder.status).toBe('PAUSED');
    expect((await api().put(`/api/reminders/${id}`).set(bearer(w.mother2.token)).send(body)).status).toBe(404);
  });

  it('audit log records patient views without medical content', async () => {
    await api().get(`/api/patients/${w.mother1.patientId}`).set(bearer(w.asha1.token));
    const logs = await api().get('/api/admin/audit-logs?action=PATIENT_VIEW').set(bearer(w.admin.token));
    expect(logs.body.logs.length).toBeGreaterThan(0);
    expect(JSON.stringify(logs.body.logs)).not.toMatch(/BLEEDING|symptom/i);
  });

  it('CSV export minimises data (no names or phone numbers)', async () => {
    const res = await api().get('/api/admin/reports/patients').set(bearer(w.admin.token));
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.text).not.toContain('Test Mother One');
    expect(res.text).toContain('patientCode');
  });
});
