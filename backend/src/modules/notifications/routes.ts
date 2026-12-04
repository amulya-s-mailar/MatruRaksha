import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../database/prisma';
import { authenticate, getAuth } from '../../middleware/auth';
import { toNotificationDto } from '../../services/mappers';
import { notFound } from '../../utils/errors';

export const notificationsRouter = Router();
notificationsRouter.use(authenticate);

notificationsRouter.get('/', async (req, res) => {
  const { limit } = z.object({ limit: z.coerce.number().int().min(1).max(200).default(50) }).parse(req.query);
  const rows = await prisma.notification.findMany({ where: { userId: getAuth(req).userId }, orderBy: { createdAt: 'desc' }, take: limit });
  res.json({ notifications: rows.map(toNotificationDto) });
});

notificationsRouter.post('/read-all', async (req, res) => {
  const r = await prisma.notification.updateMany({ where: { userId: getAuth(req).userId, readAt: null }, data: { readAt: new Date() } });
  res.json({ updated: r.count });
});

notificationsRouter.post('/:id/read', async (req, res) => {
  const n = await prisma.notification.findUnique({ where: { id: String(req.params.id) } });
  if (!n || n.userId !== getAuth(req).userId) throw notFound();
  const updated = n.readAt ? n : await prisma.notification.update({ where: { id: n.id }, data: { readAt: new Date() } });
  res.json({ notification: toNotificationDto(updated) });
});

/** Register an FCM token for this device (push is optional — the app works without it). */
notificationsRouter.post('/device-token', async (req, res) => {
  const { token, platform } = z.object({ token: z.string().min(10).max(4096), platform: z.enum(['android', 'web']) }).parse(req.body);
  const userId = getAuth(req).userId;
  await prisma.deviceToken.upsert({ where: { token }, create: { token, platform, userId }, update: { userId, platform } });
  res.json({ ok: true });
});

notificationsRouter.delete('/device-token', async (req, res) => {
  const { token } = z.object({ token: z.string().min(10).max(4096) }).parse(req.body);
  await prisma.deviceToken.deleteMany({ where: { token, userId: getAuth(req).userId } });
  res.json({ ok: true });
});
