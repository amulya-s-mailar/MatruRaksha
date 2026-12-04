import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/database/prisma';

export const app = createApp();
export const api = () => request(app);
let seq = 0;
const uniquePhone = () => `9${String(Date.now()).slice(-6)}${String(seq++ % 1000).padStart(3, '0')}`;

export async function login(phone: string, password: string): Promise<string> {
  const res = await api().post('/api/auth/login').send({ phone, password });
  if (res.status !== 200) throw new Error(`login failed ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.token as string;
}

/** Builds an isolated world: 2 ASHAs, 2 mothers (one per ASHA), an admin. Valid mobile numbers are used but no SMS provider is configured. */
export async function makeWorld() {
  const pw = bcrypt.hashSync('Password@1', 4);
  const mk = (role: string, name: string, extra: object = {}) =>
    prisma.user.create({ data: { phone: uniquePhone(), name, passwordHash: pw, role, status: 'ACTIVE', ...extra }, include: { ashaWorker: true, patient: true } });
  const admin = await mk('ADMIN', 'Test Admin');
  const asha1 = await mk('ASHA', 'Test ASHA One', { ashaWorker: { create: { ashaCode: `A-${randomUUID().slice(0, 8)}`, village: 'V1', district: 'D1' } } });
  const asha2 = await mk('ASHA', 'Test ASHA Two', { ashaWorker: { create: { ashaCode: `A-${randomUUID().slice(0, 8)}`, village: 'V2', district: 'D1' } } });
  const mkMother = async (name: string, ashaId: string) => {
    const u = await mk('MOTHER', name, {
      patient: {
        create: { patientCode: `MR-T${randomUUID().slice(0, 6)}`, name, phone: uniquePhone(), village: 'V1', district: 'D1', assignedAshaId: ashaId, consentDataProcessing: true, consentSms: true },
      },
    });
    await prisma.familyContact.create({ data: { id: randomUUID(), patientId: u.patient!.id, name: 'Test Husband', relation: 'HUSBAND', phone: '9876500001', isPrimary: true, notifyOnSos: true } });
    return u;
  };
  const mother1 = await mkMother('Test Mother One', asha1.ashaWorker!.id);
  const mother2 = await mkMother('Test Mother Two', asha2.ashaWorker!.id);
  return {
    admin: { user: admin, token: await login(admin.phone, 'Password@1') },
    asha1: { user: asha1, ashaId: asha1.ashaWorker!.id, token: await login(asha1.phone, 'Password@1') },
    asha2: { user: asha2, ashaId: asha2.ashaWorker!.id, token: await login(asha2.phone, 'Password@1') },
    mother1: { user: mother1, patientId: mother1.patient!.id, token: await login(mother1.phone, 'Password@1') },
    mother2: { user: mother2, patientId: mother2.patient!.id, token: await login(mother2.phone, 'Password@1') },
  };
}

export const bearer = (t: string) => ({ authorization: `Bearer ${t}` });

export function checkinBody(patientId: string, symptoms: Array<[string, boolean]>, extra: object = {}) {
  return {
    id: randomUUID(),
    patientId,
    source: 'MOTHER_APP',
    language: 'kn',
    symptoms: symptoms.map(([code, present]) => ({ code, present, inputMethod: 'PICTURE' })),
    recordedAt: new Date().toISOString(),
    ...extra,
  };
}

export function sosEvent(patientId: string, extra: object = {}) {
  return {
    id: randomUUID(),
    patientId,
    emergencyType: 'GENERAL',
    latitude: 12.3,
    longitude: 76.6,
    locationAccuracy: 20,
    locationAt: new Date().toISOString(),
    triggeredAt: new Date().toISOString(),
    status: 'ACTIVE',
    internetAvailable: true,
    ...extra,
  };
}
