import { describe, expect, it } from 'vitest';
import {
  aggregateDeliveryStatus,
  buildSosMessage,
  eddFromLmp,
  gestationalAge,
  haversineKm,
  isValidIndianMobile,
  maskPhone,
  nextDeliveryStatus,
  nextPmsmaDate,
  normalizePhone,
  registerSchema,
  checkinPayload,
} from './index';

describe('phone helpers', () => {
  it('normalises +91 / 0 prefixes', () => {
    expect(normalizePhone('+91 98450 12345')).toBe('9845012345');
    expect(normalizePhone('09845012345')).toBe('9845012345');
  });
  it('validates Indian mobile numbers and rejects synthetic demo numbers', () => {
    expect(isValidIndianMobile('9845012345')).toBe(true);
    expect(isValidIndianMobile('1000000101')).toBe(false);
    expect(isValidIndianMobile('12345')).toBe(false);
  });
  it('masks numbers', () => {
    expect(maskPhone('9845012345')).toBe('98xxxxxx45');
  });
});

describe('pregnancy dates', () => {
  it('computes EDD with Naegele rule (LMP + 280 days)', () => {
    expect(eddFromLmp('2026-01-01')).toBe('2026-10-08');
  });
  it('computes gestational age from EDD', () => {
    const ga = gestationalAge({ edd: '2026-10-08' }, new Date('2026-04-02T10:00:00Z'));
    expect(ga).toMatchObject({ weeks: 13, days: 0, trimester: 2 });
  });
  it('returns null for implausible dates', () => {
    expect(gestationalAge({ lmp: '2030-01-01' }, new Date('2026-01-01'))).toBeNull();
    expect(gestationalAge({})).toBeNull();
  });
  it('finds the next PMSMA day (9th)', () => {
    expect(nextPmsmaDate(new Date('2026-03-05T00:00:00Z'))).toBe('2026-03-09');
    expect(nextPmsmaDate(new Date('2026-03-10T00:00:00Z'))).toBe('2026-04-09');
  });
});

describe('SOS message', () => {
  it('contains identification and location but no medical details', () => {
    const msg = buildSosMessage({
      patientCode: 'MR-0001',
      patientName: 'Demo Mother',
      latitude: 12.29581,
      longitude: 76.63938,
      accuracyMeters: 14.6,
      triggeredAt: '2026-12-01T04:30:00Z',
      ashaCode: 'ASHA-001',
    });
    expect(msg).toContain('MATRURAKSHA EMERGENCY SOS');
    expect(msg).toContain('Patient ID: MR-0001');
    expect(msg).toContain('Location: 12.29581, 76.63938 (+/-15m)');
    expect(msg).toContain('Time: 01-12-2026 10:00 IST');
    expect(msg).toContain('Assigned ASHA: ASHA-001');
    expect(msg).not.toMatch(/bleed|risk|RED|symptom/i);
  });
  it('states clearly when location is unavailable', () => {
    const msg = buildSosMessage({ patientCode: 'MR-1', patientName: 'X', triggeredAt: new Date(), ashaCode: null });
    expect(msg).toContain('Location: Not available');
    expect(msg).not.toContain('Map:');
  });
});

describe('delivery status', () => {
  it('aggregates to the furthest status', () => {
    expect(aggregateDeliveryStatus([])).toBe('NONE');
    expect(aggregateDeliveryStatus(['FAILED', 'SENT_TO_PROVIDER', 'QUEUED'])).toBe('SENT_TO_PROVIDER');
    expect(aggregateDeliveryStatus(['FAILED'])).toBe('FAILED');
  });
  it('never regresses from DELIVERED and allows retry after FAILED', () => {
    expect(nextDeliveryStatus('DELIVERED', 'SENT_TO_PROVIDER')).toBe('DELIVERED');
    expect(nextDeliveryStatus('DELIVERED', 'FAILED')).toBe('DELIVERED');
    expect(nextDeliveryStatus('SENT_TO_PROVIDER', 'ATTEMPTED')).toBe('SENT_TO_PROVIDER');
    expect(nextDeliveryStatus('FAILED', 'ATTEMPTED')).toBe('ATTEMPTED');
    expect(nextDeliveryStatus('SENT_TO_PROVIDER', 'FAILED')).toBe('FAILED');
  });
});

describe('geo', () => {
  it('computes haversine distance', () => {
    const d = haversineKm({ latitude: 12.9716, longitude: 77.5946 }, { latitude: 12.2958, longitude: 76.6394 });
    expect(d).toBeGreaterThan(125);
    expect(d).toBeLessThan(130);
  });
});

describe('schemas', () => {
  it('requires consent for mother registration', () => {
    const r = registerSchema.safeParse({
      role: 'MOTHER', name: 'Demo', phone: '9845012345', password: 'password1', village: 'Vill', district: 'Dist',
    });
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toContain('consent_required');
  });
  it('accepts a valid check-in payload', () => {
    const r = checkinPayload.safeParse({
      id: crypto.randomUUID(),
      patientId: crypto.randomUUID(),
      source: 'MOTHER_APP',
      language: 'kn',
      symptoms: [{ code: 'FEVER', present: true, inputMethod: 'PICTURE' }],
      recordedAt: new Date().toISOString(),
    });
    expect(r.success).toBe(true);
  });
});
