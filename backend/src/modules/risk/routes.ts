import { Router } from 'express';
import { z } from 'zod';
import { assessRisk } from '@matruraksha/risk-engine';
import { observationsPayload, SYMPTOM_CODES } from '@matruraksha/shared';
import { prisma } from '../../database/prisma';
import { authenticate, getAuth } from '../../middleware/auth';
import { assertPatientAccess } from '../../services/access';
import { toRiskDto } from '../../services/mappers';
import { getRuleSet } from '../../services/settings';

export const riskRouter = Router();
riskRouter.use(authenticate);

const assessSchema = z.object({
  symptoms: z.partialRecord(z.enum(SYMPTOM_CODES), z.boolean()).default({}),
  observations: observationsPayload.default({}),
  medicinesTaken: z.boolean().nullish(),
  checkupAttended: z.boolean().nullish(),
});

/** Stateless assessment (nothing stored). Use POST /api/checkins to record a check-in. */
riskRouter.post('/assess', async (req, res) => {
  const input = assessSchema.parse(req.body);
  res.json({ result: assessRisk(input, await getRuleSet()) });
});

/** The active rule set — clients cache it so offline assessments use the same rules as the server. */
riskRouter.get('/ruleset', async (_req, res) => {
  res.json({ ruleSet: await getRuleSet() });
});

riskRouter.get('/:patientId', async (req, res) => {
  const p = await assertPatientAccess(getAuth(req), String(req.params.patientId));
  const rows = await prisma.riskAssessment.findMany({ where: { patientId: p.id }, orderBy: { assessedAt: 'desc' }, take: 50 });
  res.json({ latest: rows[0] ? toRiskDto(rows[0]) : null, history: rows.map(toRiskDto) });
});
