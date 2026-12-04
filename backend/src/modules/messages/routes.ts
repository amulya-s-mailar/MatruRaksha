import { Router } from 'express';
import { messagePayload } from '@matruraksha/shared';
import { prisma } from '../../database/prisma';
import { authenticate, getAuth, requireRole } from '../../middleware/auth';
import { assertPatientAccess } from '../../services/access';
import { toMessageDto } from '../../services/mappers';
import { notifyMessageRecipient } from '../sync/service';

export const messagesRouter = Router();
messagesRouter.use(authenticate, requireRole('MOTHER', 'ASHA'));

messagesRouter.get('/:patientId', async (req, res) => {
  const p = await assertPatientAccess(getAuth(req), String(req.params.patientId));
  const rows = await prisma.message.findMany({ where: { patientId: p.id }, include: { sender: { select: { role: true, name: true } } }, orderBy: { sentAt: 'asc' }, take: 500 });
  res.json({ messages: rows.map(toMessageDto) });
});

messagesRouter.post('/', async (req, res) => {
  const auth = getAuth(req);
  const input = messagePayload.parse(req.body);
  await assertPatientAccess(auth, input.patientId);
  const existing = await prisma.message.findUnique({ where: { id: input.id }, include: { sender: true } });
  if (existing) {
    res.json({ message: toMessageDto(existing) });
    return;
  }
  const m = await prisma.message.create({
    data: { id: input.id, patientId: input.patientId, senderId: auth.userId, body: input.body, sentAt: new Date(input.sentAt) },
    include: { sender: true },
  });
  await notifyMessageRecipient(auth, input.patientId);
  res.status(201).json({ message: toMessageDto(m) });
});
