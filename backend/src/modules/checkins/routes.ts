import { Router } from 'express';
import { z } from 'zod';
import { checkinPayload } from '@matruraksha/shared';
import { prisma } from '../../database/prisma';
import { authenticate, getAuth } from '../../middleware/auth';
import { assertPatientAccess } from '../../services/access';
import { checkinInclude, toCheckinDto } from '../../services/mappers';
import { createCheckin } from './service';

export const checkinsRouter = Router();
checkinsRouter.use(authenticate);

checkinsRouter.post('/', async (req, res) => {
  const result = await createCheckin(getAuth(req), checkinPayload.parse(req.body));
  res.status(result.duplicate ? 200 : 201).json(result);
});

/** Latest check-in for a patient. */
checkinsRouter.get('/:patientId', async (req, res) => {
  const p = await assertPatientAccess(getAuth(req), String(req.params.patientId));
  const latest = await prisma.healthCheckin.findFirst({ where: { patientId: p.id, deletedAt: null }, include: checkinInclude, orderBy: { recordedAt: 'desc' } });
  res.json({ checkin: latest ? toCheckinDto(latest) : null });
});

checkinsRouter.get('/:patientId/history', async (req, res) => {
  const p = await assertPatientAccess(getAuth(req), String(req.params.patientId));
  const { limit } = z.object({ limit: z.coerce.number().int().min(1).max(200).default(50) }).parse(req.query);
  const rows = await prisma.healthCheckin.findMany({ where: { patientId: p.id, deletedAt: null }, include: checkinInclude, orderBy: { recordedAt: 'desc' }, take: limit });
  res.json({ checkins: rows.map(toCheckinDto) });
});
