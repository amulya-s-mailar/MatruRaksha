import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { CONSENT_VERSION, eddFromLmp, patientPayload, zDate, zMobile, zName } from '@matruraksha/shared';
import { prisma } from '../../database/prisma';
import { authenticate, getAuth, requireRole } from '../../middleware/auth';
import { assertPatientAccess, patientScopeWhere } from '../../services/access';
import { audit } from '../../services/audit';
import { toAshaWorkerDto, toFamilyContactDto, toPatientDto, toPregnancyDto, toRiskDto } from '../../services/mappers';
import { generatePatientCode } from '../../utils/codes';
import { conflict } from '../../utils/errors';

export const patientsRouter = Router();
patientsRouter.use(authenticate);

const listQuery = z.object({
  search: z.string().trim().max(100).optional(),
  risk: z.enum(['GREEN', 'YELLOW', 'RED', 'NONE']).optional(),
  village: z.string().trim().max(100).optional(),
  ashaId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

patientsRouter.get('/', async (req, res) => {
  const auth = getAuth(req);
  const q = listQuery.parse(req.query);
  const rows = await prisma.patient.findMany({
    where: {
      AND: [
        patientScopeWhere(auth),
        q.search ? { OR: [{ name: { contains: q.search } }, { patientCode: { contains: q.search.toUpperCase() } }, { village: { contains: q.search } }] } : {},
        q.risk ? { latestRiskLevel: q.risk === 'NONE' ? null : q.risk } : {},
        q.village ? { village: q.village } : {},
        q.ashaId && auth.role === 'ADMIN' ? { assignedAshaId: q.ashaId } : {},
      ],
    },
    include: { pregnancies: { where: { status: 'ACTIVE', deletedAt: null }, take: 1, orderBy: { createdAt: 'desc' } }, assignedAsha: { select: { ashaCode: true } } },
    orderBy: [{ latestRiskLevel: 'desc' }, { name: 'asc' }],
    take: q.limit,
  });
  res.json({
    patients: rows.map((p) => ({ ...toPatientDto(p), eddDate: p.pregnancies[0]?.eddDate ?? null, ashaCode: p.assignedAsha?.ashaCode ?? null })),
  });
});

const createSchema = z.object({
  name: zName,
  phone: zMobile,
  age: z.number().int().min(12).max(60).nullish(),
  village: z.string().trim().min(2).max(100),
  district: z.string().trim().min(2).max(100),
  address: z.string().trim().max(300).nullish(),
  lmpDate: zDate.nullish(),
  eddDate: zDate.nullish(),
  consentDataProcessing: z.literal(true),
  consentSms: z.boolean().default(false),
});

/** ASHA (field registration) or admin creates a patient record without a login account. */
patientsRouter.post('/', requireRole('ASHA', 'ADMIN'), async (req, res) => {
  const auth = getAuth(req);
  const input = createSchema.parse(req.body);
  const dup = await prisma.patient.findFirst({ where: { phone: input.phone, deletedAt: null }, select: { id: true } });
  if (dup) throw conflict('PATIENT_PHONE_EXISTS');
  const edd = input.eddDate ?? (input.lmpDate ? eddFromLmp(input.lmpDate) : null);
  const patient = await prisma.patient.create({
    data: {
      patientCode: await generatePatientCode(),
      name: input.name,
      phone: input.phone,
      age: input.age ?? null,
      village: input.village,
      district: input.district,
      address: input.address ?? null,
      assignedAshaId: auth.role === 'ASHA' ? auth.ashaWorkerId : null,
      consentDataProcessing: true,
      consentSms: input.consentSms,
      consentGivenAt: new Date(),
      consentVersion: CONSENT_VERSION,
      pregnancies: edd ? { create: { id: randomUUID(), lmpDate: input.lmpDate ?? null, eddDate: edd } } : undefined,
    },
  });
  await audit(auth, 'PATIENT_CREATE', 'Patient', patient.id, undefined, req.ip);
  res.status(201).json({ patient: toPatientDto(patient) });
});

patientsRouter.get('/:id', async (req, res) => {
  const auth = getAuth(req);
  const p = await assertPatientAccess(auth, String(req.params.id));
  const [pregnancies, contacts, asha, risk] = await Promise.all([
    prisma.pregnancy.findMany({ where: { patientId: p.id, deletedAt: null }, orderBy: { createdAt: 'desc' } }),
    prisma.familyContact.findMany({ where: { patientId: p.id, deletedAt: null } }),
    p.assignedAshaId ? prisma.aSHAWorker.findUnique({ where: { id: p.assignedAshaId }, include: { user: { select: { name: true, phone: true } } } }) : null,
    prisma.riskAssessment.findFirst({ where: { patientId: p.id }, orderBy: { assessedAt: 'desc' } }),
  ]);
  await audit(auth, 'PATIENT_VIEW', 'Patient', p.id, undefined, req.ip);
  res.json({
    patient: toPatientDto(p),
    pregnancies: pregnancies.map(toPregnancyDto),
    familyContacts: contacts.map(toFamilyContactDto),
    asha: asha ? toAshaWorkerDto(asha) : null,
    latestRisk: risk ? toRiskDto(risk) : null,
  });
});

const updateSchema = patientPayload.omit({ id: true, phone: true }).partial();

patientsRouter.put('/:id', async (req, res) => {
  const auth = getAuth(req);
  const p = await assertPatientAccess(auth, String(req.params.id));
  const input = updateSchema.parse(req.body);
  const updated = await prisma.patient.update({
    where: { id: p.id },
    data: {
      name: input.name,
      age: input.age,
      village: input.village,
      district: input.district,
      address: input.address,
      bloodGroup: input.bloodGroup,
      ...(auth.role === 'MOTHER' && typeof input.consentSms === 'boolean' ? { consentSms: input.consentSms } : {}),
    },
  });
  await audit(auth, 'PATIENT_UPDATE', 'Patient', p.id, undefined, req.ip);
  res.json({ patient: toPatientDto(updated) });
});
