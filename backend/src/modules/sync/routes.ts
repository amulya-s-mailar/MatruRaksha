import { Router } from 'express';
import { z } from 'zod';
import { syncPushSchema, type SyncPushResponse } from '@matruraksha/shared';
import { authenticate, getAuth } from '../../middleware/auth';
import { pull, pushOps } from './service';

export const syncRouter = Router();
syncRouter.use(authenticate);

syncRouter.post('/push', async (req, res) => {
  const input = syncPushSchema.parse(req.body);
  const results = await pushOps(getAuth(req), input.deviceId, input.ops);
  const body: SyncPushResponse = { serverTime: new Date().toISOString(), results };
  res.json(body);
});

syncRouter.get('/pull', async (req, res) => {
  const { since } = z.object({ since: z.iso.datetime({ offset: true }).optional() }).parse(req.query);
  res.json(await pull(getAuth(req), since ? new Date(since) : null));
});
