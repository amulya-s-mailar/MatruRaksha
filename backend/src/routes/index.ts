import { Router } from 'express';
import { adminRouter } from '../modules/admin/routes';
import { ashaRouter } from '../modules/asha/routes';
import { authRouter } from '../modules/auth/routes';
import { checkinsRouter } from '../modules/checkins/routes';
import { hospitalsRouter } from '../modules/hospitals/routes';
import { messagesRouter } from '../modules/messages/routes';
import { notificationsRouter } from '../modules/notifications/routes';
import { patientsRouter } from '../modules/patients/routes';
import { remindersRouter } from '../modules/reminders/routes';
import { riskRouter } from '../modules/risk/routes';
import { sosRouter } from '../modules/sos/routes';
import { syncRouter } from '../modules/sync/routes';
import { apiLimiter } from '../middleware/rateLimit';

export function apiRouter(): Router {
  const r = Router();
  // SOS first, with its own generous limiter, so general API throttling can never block an emergency.
  r.use('/sos', sosRouter);
  r.use(apiLimiter);
  r.use('/auth', authRouter);
  r.use('/patients', patientsRouter);
  r.use('/checkins', checkinsRouter);
  r.use('/risk', riskRouter);
  r.use('/asha', ashaRouter);
  r.use('/reminders', remindersRouter);
  r.use('/sync', syncRouter);
  r.use('/hospitals', hospitalsRouter);
  r.use('/notifications', notificationsRouter);
  r.use('/messages', messagesRouter);
  r.use('/admin', adminRouter);
  return r;
}
