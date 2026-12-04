import { Router } from 'express';
import { ashaVisitPayload, toDateOnly } from '@matruraksha/shared';
import { prisma } from '../../database/prisma';
import { authenticate, getAuth, requireRole } from '../../middleware/auth';
import { assertPatientAccess, patientScopeWhere } from '../../services/access';
import { audit } from '../../services/audit';
import { toAshaVisitDto, toPatientDto } from '../../services/mappers';
import { conflict } from '../../utils/errors';
import { listActive } from '../sos/service';

export const ashaRouter = Router();
ashaRouter.use(authenticate, requireRole('ASHA'));

ashaRouter.get('/patients', async (req, res) => {
  const auth = getAuth(req);
  const rows = await prisma.patient.findMany({
    where: patientScopeWhere(auth),
    include: { pregnancies: { where: { status: 'ACTIVE', deletedAt: null }, take: 1, orderBy: { createdAt: 'desc' } } },
    orderBy: [{ latestRiskLevel: 'desc' }, { name: 'asc' }],
  });
  res.json({ patients: rows.map((p) => ({ ...toPatientDto(p), eddDate: p.pregnancies[0]?.eddDate ?? null })) });
});

ashaRouter.post('/visits', async (req, res) => {
  const auth = getAuth(req);
  const input = ashaVisitPayload.parse(req.body);
  await assertPatientAccess(auth, input.patientId);
  if (await prisma.aSHAVisit.findUnique({ where: { id: input.id }, select: { id: true } })) throw conflict('VISIT_EXISTS');
  const visit = await prisma.aSHAVisit.create({
    data: {
      id: input.id,
      patientId: input.patientId,
      ashaId: auth.ashaWorkerId!,
      visitDate: new Date(input.visitDate),
      visitType: input.visitType,
      observations: input.observations ?? null,
      bpSystolic: input.bpSystolic ?? null,
      bpDiastolic: input.bpDiastolic ?? null,
      weightKg: input.weightKg ?? null,
      hbGdl: input.hbGdl ?? null,
      ifaTabletsGiven: input.ifaTabletsGiven ?? null,
      ifaAdherence: input.ifaAdherence,
      nextVisitDate: input.nextVisitDate ?? null,
      riskLevel: input.riskLevel ?? null,
    },
  });
  await audit(auth, 'ASHA_VISIT_CREATE', 'ASHAVisit', visit.id);
  res.status(201).json({ visit: toAshaVisitDto(visit) });
});

/** Counts are computed from real records only — no placeholder statistics. */
ashaRouter.get('/dashboard', async (req, res) => {
  const auth = getAuth(req);
  const patients = await prisma.patient.findMany({ where: patientScopeWhere(auth), select: { id: true, name: true, patientCode: true, village: true, latestRiskLevel: true } });
  const ids = patients.map((p) => p.id);
  const counts = { RED: 0, YELLOW: 0, GREEN: 0, NONE: 0 };
  for (const p of patients) counts[(p.latestRiskLevel as 'RED' | 'YELLOW' | 'GREEN' | null) ?? 'NONE']++;

  const weekAhead = toDateOnly(new Date(Date.now() + 7 * 86400_000));
  const visits = await prisma.aSHAVisit.findMany({ where: { patientId: { in: ids }, deletedAt: null }, orderBy: { visitDate: 'desc' } });
  const lastVisit = new Map<string, (typeof visits)[number]>();
  for (const v of visits) if (!lastVisit.has(v.patientId)) lastVisit.set(v.patientId, v);
  const monthAgo = Date.now() - 30 * 86400_000;
  const dueVisits = patients
    .map((p) => {
      const v = lastVisit.get(p.id);
      const due = v?.nextVisitDate ?? null;
      const overdueNoVisit = !v || v.visitDate.getTime() < monthAgo;
      return { patient: p, nextVisitDate: due, lastVisitDate: v?.visitDate.toISOString() ?? null, due: (due !== null && due <= weekAhead) || overdueNoVisit };
    })
    .filter((x) => x.due);

  const recentRed = await prisma.riskAssessment.findMany({
    where: { patientId: { in: ids }, level: 'RED', assessedAt: { gt: new Date(Date.now() - 7 * 86400_000) } },
    orderBy: { assessedAt: 'desc' },
    take: 20,
    include: { patient: { select: { id: true, name: true, patientCode: true, village: true } } },
  });

  res.json({
    totals: { patients: patients.length, ...counts },
    activeSos: await listActive(auth),
    dueVisits,
    recentRed: recentRed.map((r) => ({ id: r.id, checkinId: r.checkinId, assessedAt: r.assessedAt.toISOString(), escalationStatus: r.escalationStatus, patient: r.patient })),
    unreadNotifications: await prisma.notification.count({ where: { userId: auth.userId, readAt: null } }),
  });
});
