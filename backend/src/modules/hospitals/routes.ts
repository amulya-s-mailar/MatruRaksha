import { Router } from 'express';
import { z } from 'zod';
import { hospitalSchema, sortByDistance } from '@matruraksha/shared';
import { prisma } from '../../database/prisma';
import { authenticate, getAuth, requireRole } from '../../middleware/auth';
import { audit } from '../../services/audit';
import { toHospitalDto } from '../../services/mappers';
import { notFound } from '../../utils/errors';

export const hospitalsRouter = Router();
hospitalsRouter.use(authenticate);

hospitalsRouter.get('/', async (req, res) => {
  const { district, includeInactive } = z.object({ district: z.string().max(100).optional(), includeInactive: z.coerce.boolean().default(false) }).parse(req.query);
  const rows = await prisma.hospital.findMany({
    where: { ...(district ? { district } : {}), ...(includeInactive && getAuth(req).role === 'ADMIN' ? {} : { isActive: true }) },
    orderBy: { name: 'asc' },
  });
  res.json({ hospitals: rows.map(toHospitalDto) });
});

hospitalsRouter.get('/nearby', async (req, res) => {
  const q = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180), limit: z.coerce.number().int().min(1).max(50).default(10) }).parse(req.query);
  const rows = await prisma.hospital.findMany({ where: { isActive: true } });
  const sorted = sortByDistance({ latitude: q.lat, longitude: q.lng }, rows.map(toHospitalDto)).slice(0, q.limit);
  res.json({ hospitals: sorted });
});

hospitalsRouter.post('/', requireRole('ADMIN'), async (req, res) => {
  const h = await prisma.hospital.create({ data: hospitalSchema.parse(req.body) });
  await audit(getAuth(req), 'HOSPITAL_CREATE', 'Hospital', h.id);
  res.status(201).json({ hospital: toHospitalDto(h) });
});

hospitalsRouter.put('/:id', requireRole('ADMIN'), async (req, res) => {
  const id = String(req.params.id);
  if (!(await prisma.hospital.findUnique({ where: { id }, select: { id: true } }))) throw notFound();
  const h = await prisma.hospital.update({ where: { id }, data: hospitalSchema.parse(req.body) });
  await audit(getAuth(req), 'HOSPITAL_UPDATE', 'Hospital', h.id);
  res.json({ hospital: toHospitalDto(h) });
});
