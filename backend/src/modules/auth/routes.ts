import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { CONSENT_VERSION, eddFromLmp, loginSchema, registerSchema, type AuthResponse, type AuthUser, type Role } from '@matruraksha/shared';
import { config } from '../../config';
import { prisma } from '../../database/prisma';
import { authenticate, getAuth, signToken } from '../../middleware/auth';
import { authLimiter } from '../../middleware/rateLimit';
import { audit } from '../../services/audit';
import { generateAshaCode, generatePatientCode } from '../../utils/codes';
import { AppError, conflict, unauthorized } from '../../utils/errors';

export const authRouter = Router();
const BCRYPT_ROUNDS = 12;
// Constant-time-ish defence: compare against a dummy hash when the user does not exist.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 4);

async function loadAuthUser(userId: string): Promise<AuthUser> {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { patient: { select: { id: true } }, ashaWorker: { select: { id: true } } } });
  return {
    id: u.id,
    name: u.name,
    phone: u.phone,
    role: u.role as Role,
    status: u.status as AuthUser['status'],
    preferredLanguage: u.preferredLanguage === 'en' ? 'en' : 'kn',
    patientId: u.patient?.id ?? null,
    ashaWorkerId: u.ashaWorker?.id ?? null,
  };
}

authRouter.post('/register', authLimiter, async (req, res) => {
  const input = registerSchema.parse(req.body);
  const exists = await prisma.user.findUnique({ where: { phone: input.phone }, select: { id: true } });
  if (exists) throw conflict('PHONE_ALREADY_REGISTERED');
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  if (input.role === 'MOTHER') {
    const patientCode = await generatePatientCode();
    // Auto-assign only when exactly one active ASHA serves the village; otherwise an administrator assigns.
    const ashas = await prisma.aSHAWorker.findMany({
      where: { village: input.village, district: input.district, user: { status: 'ACTIVE' } },
      select: { id: true },
      take: 2,
    });
    const assignedAshaId = ashas.length === 1 ? ashas[0]!.id : null;
    const edd = input.eddDate ?? (input.lmpDate ? eddFromLmp(input.lmpDate) : null);
    const user = await prisma.user.create({
      data: {
        phone: input.phone,
        name: input.name,
        passwordHash,
        role: 'MOTHER',
        status: 'ACTIVE',
        preferredLanguage: input.preferredLanguage,
        patient: {
          create: {
            patientCode,
            name: input.name,
            age: input.age ?? null,
            phone: input.phone,
            village: input.village,
            district: input.district,
            assignedAshaId,
            consentDataProcessing: true,
            consentSms: input.consentSms === true,
            consentGivenAt: new Date(),
            consentVersion: CONSENT_VERSION,
            pregnancies: edd ? { create: { id: randomUUID(), lmpDate: input.lmpDate ?? null, eddDate: edd, status: 'ACTIVE' } } : undefined,
          },
        },
      },
    });
    await audit({ userId: user.id, role: 'MOTHER' }, 'REGISTER', 'User', user.id, { role: 'MOTHER', consentSms: input.consentSms === true }, req.ip);
    res.status(201).json({ status: 'ACTIVE', user: await loadAuthUser(user.id) });
    return;
  }

  const ashaCode = input.ashaCode?.trim() || (await generateAshaCode());
  const codeTaken = await prisma.aSHAWorker.findUnique({ where: { ashaCode }, select: { id: true } });
  if (codeTaken) throw conflict('ASHA_CODE_TAKEN');
  const user = await prisma.user.create({
    data: {
      phone: input.phone,
      name: input.name,
      passwordHash,
      role: 'ASHA',
      status: 'PENDING', // an administrator must approve ASHA accounts
      preferredLanguage: input.preferredLanguage,
      ashaWorker: { create: { ashaCode, village: input.village, district: input.district } },
    },
  });
  await audit({ userId: user.id, role: 'ASHA' }, 'REGISTER', 'User', user.id, { role: 'ASHA' }, req.ip);
  res.status(201).json({ status: 'PENDING', user: await loadAuthUser(user.id) });
});

authRouter.post('/login', authLimiter, async (req, res) => {
  const { phone, password } = loginSchema.parse(req.body);
  const user = await prisma.user.findUnique({ where: { phone } });
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) {
    await audit(null, 'LOGIN_FAILED', 'User', user?.id ?? null, undefined, req.ip);
    throw unauthorized('INVALID_CREDENTIALS');
  }
  if (user.status === 'PENDING') throw new AppError(403, 'ACCOUNT_PENDING');
  if (user.status === 'DISABLED') throw new AppError(403, 'ACCOUNT_DISABLED');
  const expiresAt = new Date(Date.now() + config.jwtTtlHours * 3600_000);
  const session = await prisma.session.create({ data: { userId: user.id, expiresAt, userAgent: req.get('user-agent')?.slice(0, 200) ?? null } });
  await audit({ userId: user.id, role: user.role as Role }, 'LOGIN', 'User', user.id, undefined, req.ip);
  const body: AuthResponse = { token: signToken(user.id, session.id, expiresAt), expiresAt: expiresAt.toISOString(), user: await loadAuthUser(user.id) };
  res.json(body);
});

authRouter.post('/logout', authenticate, async (req, res) => {
  const auth = getAuth(req);
  await prisma.session.update({ where: { id: auth.sessionId }, data: { revokedAt: new Date() } });
  await audit(auth, 'LOGOUT', 'User', auth.userId, undefined, req.ip);
  res.json({ ok: true });
});

authRouter.get('/me', authenticate, async (req, res) => {
  res.json({ user: await loadAuthUser(getAuth(req).userId) });
});
