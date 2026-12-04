import { Router } from 'express';
import { z } from 'zod';
import { reminderPayload } from '@matruraksha/shared';
import { prisma } from '../../database/prisma';
import { authenticate, getAuth, requireRole } from '../../middleware/auth';
import { accessiblePatientIds, assertPatientAccess } from '../../services/access';
import { toReminderDto } from '../../services/mappers';
import { conflict, notFound } from '../../utils/errors';

export const remindersRouter = Router();
remindersRouter.use(authenticate, requireRole('MOTHER', 'ASHA'));

const toData = (p: z.infer<typeof reminderPayload>) => ({
  type: p.type,
  title: p.title,
  notes: p.notes ?? null,
  scheduleType: p.scheduleType,
  timeOfDay: p.timeOfDay,
  startDate: p.startDate,
  endDate: p.endDate ?? null,
  nextDueAt: new Date(p.nextDueAt),
  status: p.status,
  snoozedUntil: p.snoozedUntil ? new Date(p.snoozedUntil) : null,
  lastCompletedAt: p.lastCompletedAt ? new Date(p.lastCompletedAt) : null,
});

remindersRouter.post('/', async (req, res) => {
  const auth = getAuth(req);
  const input = reminderPayload.parse(req.body);
  await assertPatientAccess(auth, input.patientId);
  if (await prisma.medicineReminder.findUnique({ where: { id: input.id }, select: { id: true } })) throw conflict('REMINDER_EXISTS');
  const r = await prisma.medicineReminder.create({ data: { id: input.id, patientId: input.patientId, createdById: auth.userId, ...toData(input) } });
  res.status(201).json({ reminder: toReminderDto(r) });
});

remindersRouter.get('/', async (req, res) => {
  const auth = getAuth(req);
  const { patientId } = z.object({ patientId: z.uuid().optional() }).parse(req.query);
  const ids = patientId ? [(await assertPatientAccess(auth, patientId)).id] : await accessiblePatientIds(auth);
  const rows = await prisma.medicineReminder.findMany({ where: { patientId: { in: ids }, deletedAt: null }, orderBy: { nextDueAt: 'asc' } });
  res.json({ reminders: rows.map(toReminderDto) });
});

remindersRouter.put('/:id', async (req, res) => {
  const auth = getAuth(req);
  const existing = await prisma.medicineReminder.findUnique({ where: { id: String(req.params.id) } });
  if (!existing) throw notFound();
  await assertPatientAccess(auth, existing.patientId);
  const input = reminderPayload.parse({ ...req.body, id: existing.id, patientId: existing.patientId });
  const r = await prisma.medicineReminder.update({ where: { id: existing.id }, data: toData(input) });
  res.json({ reminder: toReminderDto(r) });
});
