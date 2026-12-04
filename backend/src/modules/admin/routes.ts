import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { assignPatientSchema, createAshaSchema, maskPhone, userStatusSchema } from '@matruraksha/shared';
import { prisma } from '../../database/prisma';
import { authenticate, getAuth, requireRole } from '../../middleware/auth';
import { audit } from '../../services/audit';
import { notifyUser } from '../../services/notify';
import { toAshaWorkerDto, toPatientDto } from '../../services/mappers';
import { getPushProvider } from '../../services/providers/push';
import { getSmsProvider } from '../../services/providers/sms';
import { getRuleSet, saveRuleSet } from '../../services/settings';
import { badRequest, conflict, notFound } from '../../utils/errors';
import { parseJson } from '../../utils/json';

export const adminRouter = Router();
adminRouter.use(authenticate, requireRole('ADMIN'));

/** District / village statistics computed from stored records only. */
adminRouter.get('/stats', async (req, res) => {
  const { district } = z.object({ district: z.string().max(100).optional() }).parse(req.query);
  const pWhere = { deletedAt: null, ...(district ? { district } : {}) };
  const since30 = new Date(Date.now() - 30 * 86400_000);
  const [patients, activePregnancies, ashas, pendingAshas, red, yellow, activeSos, sos30, unassigned, byVillage, districts] = await Promise.all([
    prisma.patient.count({ where: pWhere }),
    prisma.pregnancy.count({ where: { status: 'ACTIVE', deletedAt: null, patient: pWhere } }),
    prisma.user.count({ where: { role: 'ASHA', status: 'ACTIVE', ...(district ? { ashaWorker: { district } } : {}) } }),
    prisma.user.count({ where: { role: 'ASHA', status: 'PENDING' } }),
    prisma.patient.count({ where: { ...pWhere, latestRiskLevel: 'RED' } }),
    prisma.patient.count({ where: { ...pWhere, latestRiskLevel: 'YELLOW' } }),
    prisma.emergencyEvent.count({ where: { status: { in: ['ACTIVE', 'ACKNOWLEDGED'] }, patient: pWhere } }),
    prisma.emergencyEvent.count({ where: { triggeredAt: { gt: since30 }, patient: pWhere } }),
    prisma.patient.count({ where: { ...pWhere, assignedAshaId: null } }),
    prisma.patient.groupBy({ by: ['district', 'village', 'latestRiskLevel'], where: pWhere, _count: { _all: true } }),
    prisma.patient.findMany({ where: { deletedAt: null }, distinct: ['district'], select: { district: true } }),
  ]);
  const villages = new Map<string, { district: string; village: string; total: number; RED: number; YELLOW: number; GREEN: number; NONE: number }>();
  for (const g of byVillage) {
    const key = `${g.district}|${g.village}`;
    const v = villages.get(key) ?? { district: g.district, village: g.village, total: 0, RED: 0, YELLOW: 0, GREEN: 0, NONE: 0 };
    v.total += g._count._all;
    v[(g.latestRiskLevel as 'RED' | 'YELLOW' | 'GREEN' | null) ?? 'NONE'] += g._count._all;
    villages.set(key, v);
  }
  res.json({
    totals: { patients, activePregnancies, ashas, pendingAshas, red, yellow, activeSos, sos30, unassigned },
    villages: [...villages.values()].sort((a, b) => b.RED - a.RED || b.total - a.total),
    districts: districts.map((d) => d.district).sort(),
  });
});

adminRouter.put('/patients/:id/assign', async (req, res) => {
  const auth = getAuth(req);
  const { ashaId } = assignPatientSchema.parse(req.body);
  const patient = await prisma.patient.findUnique({ where: { id: String(req.params.id) } });
  if (!patient || patient.deletedAt) throw notFound();
  if (ashaId) {
    const asha = await prisma.aSHAWorker.findUnique({ where: { id: ashaId }, include: { user: true } });
    if (!asha || asha.user.status !== 'ACTIVE') throw badRequest('ASHA_NOT_ACTIVE');
  }
  const updated = await prisma.patient.update({ where: { id: patient.id }, data: { assignedAshaId: ashaId } });
  await audit(auth, 'PATIENT_ASSIGN', 'Patient', patient.id, { ashaId });
  if (ashaId) {
    const asha = await prisma.aSHAWorker.findUniqueOrThrow({ where: { id: ashaId } });
    await notifyUser({ userId: asha.userId, type: 'ASSIGNMENT', titleKey: 'notify.assignedTitle', bodyKey: 'notify.assignedBody', params: { code: patient.patientCode, village: patient.village }, data: { patientId: patient.id }, push: true });
  }
  res.json({ patient: toPatientDto(updated) });
});

adminRouter.get('/asha', async (_req, res) => {
  const rows = await prisma.aSHAWorker.findMany({
    include: { user: { select: { name: true, phone: true, status: true } }, _count: { select: { patients: { where: { deletedAt: null } } } } },
    orderBy: { ashaCode: 'asc' },
  });
  res.json({ ashaWorkers: rows.map((a) => ({ ...toAshaWorkerDto(a), status: a.user.status, patientCount: a._count.patients })) });
});

adminRouter.post('/asha', async (req, res) => {
  const auth = getAuth(req);
  const input = createAshaSchema.parse(req.body);
  if (await prisma.user.findUnique({ where: { phone: input.phone }, select: { id: true } })) throw conflict('PHONE_ALREADY_REGISTERED');
  if (await prisma.aSHAWorker.findUnique({ where: { ashaCode: input.ashaCode }, select: { id: true } })) throw conflict('ASHA_CODE_TAKEN');
  const user = await prisma.user.create({
    data: {
      phone: input.phone,
      name: input.name,
      passwordHash: await bcrypt.hash(input.password, 12),
      role: 'ASHA',
      status: 'ACTIVE',
      ashaWorker: { create: { ashaCode: input.ashaCode, village: input.village, district: input.district, subCentre: input.subCentre ?? null, phc: input.phc ?? null } },
    },
    include: { ashaWorker: { include: { user: { select: { name: true, phone: true } } } } },
  });
  await audit(auth, 'ASHA_CREATE', 'ASHAWorker', user.ashaWorker!.id);
  res.status(201).json({ ashaWorker: toAshaWorkerDto(user.ashaWorker!) });
});

adminRouter.get('/users', async (req, res) => {
  const q = z.object({ role: z.enum(['MOTHER', 'ASHA', 'ADMIN']).optional(), status: z.enum(['ACTIVE', 'PENDING', 'DISABLED']).optional() }).parse(req.query);
  const rows = await prisma.user.findMany({
    where: { ...(q.role ? { role: q.role } : {}), ...(q.status ? { status: q.status } : {}) },
    select: { id: true, name: true, phone: true, role: true, status: true, createdAt: true, ashaWorker: { select: { ashaCode: true, village: true } }, patient: { select: { patientCode: true, village: true } } },
    orderBy: { createdAt: 'desc' },
    take: 500,
  });
  res.json({ users: rows.map((u) => ({ ...u, phone: maskPhone(u.phone), createdAt: u.createdAt.toISOString() })) });
});

adminRouter.put('/users/:id/status', async (req, res) => {
  const auth = getAuth(req);
  const { status } = userStatusSchema.parse(req.body);
  const id = String(req.params.id);
  if (id === auth.userId) throw badRequest('CANNOT_CHANGE_OWN_STATUS');
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw notFound();
  await prisma.user.update({ where: { id }, data: { status } });
  if (status === 'DISABLED') await prisma.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
  await audit(auth, status === 'ACTIVE' ? 'USER_ACTIVATE' : 'USER_DISABLE', 'User', id);
  res.json({ ok: true });
});

adminRouter.get('/audit-logs', async (req, res) => {
  const q = z.object({ limit: z.coerce.number().int().min(1).max(1000).default(200), action: z.string().max(60).optional() }).parse(req.query);
  const rows = await prisma.auditLog.findMany({
    where: q.action ? { action: q.action } : {},
    orderBy: { createdAt: 'desc' },
    take: q.limit,
    include: { actor: { select: { name: true } } },
  });
  res.json({
    logs: rows.map((l) => ({ id: l.id, action: l.action, entity: l.entity, entityId: l.entityId, actorRole: l.actorRole, actorName: l.actor?.name ?? null, metadata: parseJson(l.metadata, {}), createdAt: l.createdAt.toISOString() })),
  });
});

adminRouter.get('/settings/ruleset', async (_req, res) => {
  res.json({ ruleSet: await getRuleSet() });
});

adminRouter.put('/settings/ruleset', async (req, res) => {
  const auth = getAuth(req);
  const rs = await saveRuleSet(req.body?.ruleSet, auth.userId);
  await audit(auth, 'RULESET_UPDATE', 'SystemSetting', 'risk.ruleset', { version: rs.version, reviewStatus: rs.reviewStatus });
  res.json({ ruleSet: rs });
});

adminRouter.get('/settings/providers', async (_req, res) => {
  const sms = getSmsProvider();
  const push = getPushProvider();
  res.json({ sms: { name: sms.name, configured: sms.configured }, push: { name: push.name, configured: push.configured } });
});

const csv = (rows: Array<Record<string, unknown>>) => {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]!);
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    // prevent CSV formula injection in spreadsheet apps
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return [headers.join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\n');
};

adminRouter.get('/reports/:type', async (req, res) => {
  const auth = getAuth(req);
  const type = z.enum(['patients', 'sos', 'risk']).parse(req.params.type);
  let rows: Array<Record<string, unknown>> = [];
  if (type === 'patients') {
    const ps = await prisma.patient.findMany({ where: { deletedAt: null }, include: { assignedAsha: { select: { ashaCode: true } }, pregnancies: { where: { status: 'ACTIVE' }, take: 1 } } });
    // Data minimisation: no names, phone numbers or clinical details in exports.
    rows = ps.map((p) => ({ patientCode: p.patientCode, village: p.village, district: p.district, ashaCode: p.assignedAsha?.ashaCode ?? '', eddDate: p.pregnancies[0]?.eddDate ?? '', latestRisk: p.latestRiskLevel ?? '', registeredAt: p.createdAt.toISOString() }));
  } else if (type === 'sos') {
    const es = await prisma.emergencyEvent.findMany({ include: { patient: { select: { patientCode: true, village: true } }, assignedAsha: { select: { ashaCode: true } } }, orderBy: { triggeredAt: 'desc' } });
    rows = es.map((e) => ({ id: e.id, patientCode: e.patient.patientCode, village: e.patient.village, ashaCode: e.assignedAsha?.ashaCode ?? '', triggeredAt: e.triggeredAt.toISOString(), receivedAt: e.receivedAt.toISOString(), status: e.status, internetAtTrigger: e.internetAvailable, smsStatus: e.smsStatus, pushStatus: e.pushStatus, acknowledgedAt: e.acknowledgedAt?.toISOString() ?? '', resolvedAt: e.resolvedAt?.toISOString() ?? '' }));
  } else {
    const g = await prisma.patient.groupBy({ by: ['district', 'village', 'latestRiskLevel'], where: { deletedAt: null }, _count: { _all: true } });
    rows = g.map((x) => ({ district: x.district, village: x.village, risk: x.latestRiskLevel ?? 'NOT_ASSESSED', patients: x._count._all }));
  }
  await audit(auth, 'REPORT_EXPORT', 'Report', type);
  res.setHeader('content-type', 'text/csv; charset=utf-8');
  res.setHeader('content-disposition', `attachment; filename="matruraksha-${type}-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(csv(rows));
});
