import { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { sosResolveSchema, sosTriggerSchema } from '@matruraksha/shared';
import { config } from '../../config';
import { authenticate, getAuth, requireRole } from '../../middleware/auth';
import { sosLimiter } from '../../middleware/rateLimit';
import { unauthorized } from '../../utils/errors';
import { acknowledgeSos, applyProviderReceipt, getSosForUser, listActive, listHistory, resolveSos, triggerSos } from './service';

export const sosRouter = Router();

/** SMS gateway delivery receipts (no user auth; shared secret). Registered before `authenticate`. */
sosRouter.post('/provider/sms-receipt', async (req, res) => {
  const secret = req.get('x-webhook-secret') ?? '';
  const expected = config.sms.webhookSecret;
  if (!expected || secret.length !== expected.length || !timingSafeEqual(Buffer.from(secret), Buffer.from(expected))) throw unauthorized('BAD_WEBHOOK_SECRET');
  const body = z.object({ id: z.string().min(1).max(120), delivered: z.boolean(), error: z.string().max(200).optional() }).parse(req.body);
  res.json({ matched: await applyProviderReceipt(body.id, body.delivered, body.error) });
});

sosRouter.use(sosLimiter, authenticate);

sosRouter.post('/trigger', requireRole('MOTHER', 'ASHA'), async (req, res) => {
  const result = await triggerSos(getAuth(req), sosTriggerSchema.parse(req.body));
  res.status(result.created ? 201 : 200).json(result);
});

sosRouter.get('/active', async (req, res) => {
  res.json({ events: await listActive(getAuth(req)) });
});

sosRouter.get('/history', async (req, res) => {
  const q = z.object({ limit: z.coerce.number().int().min(1).max(500).default(100), patientId: z.uuid().optional() }).parse(req.query);
  res.json({ events: await listHistory(getAuth(req), q) });
});

sosRouter.get('/:id', async (req, res) => {
  res.json(await getSosForUser(getAuth(req), z.uuid().parse(req.params.id)));
});

sosRouter.post('/:id/acknowledge', requireRole('ASHA', 'ADMIN'), async (req, res) => {
  res.json(await acknowledgeSos(getAuth(req), z.uuid().parse(req.params.id)));
});

sosRouter.post('/:id/resolve', async (req, res) => {
  res.json(await resolveSos(getAuth(req), z.uuid().parse(req.params.id), sosResolveSchema.parse(req.body ?? {})));
});
