import type { Prisma } from '@prisma/client';
import { prisma } from '../database/prisma';
import { notFound } from '../utils/errors';
import type { AuthContext } from '../types';

/**
 * Patient-level authorization — the single place that decides who may see whose records.
 *  - MOTHER: only her own patient record
 *  - ASHA:   only patients assigned to her
 *  - ADMIN:  all patients
 */
export function patientScopeWhere(auth: AuthContext): Prisma.PatientWhereInput {
  switch (auth.role) {
    case 'MOTHER':
      return { id: auth.patientId ?? '__none__', deletedAt: null };
    case 'ASHA':
      return { assignedAshaId: auth.ashaWorkerId ?? '__none__', deletedAt: null };
    case 'ADMIN':
      return { deletedAt: null };
  }
}

export async function canAccessPatient(auth: AuthContext, patientId: string): Promise<boolean> {
  if (auth.role === 'MOTHER') return auth.patientId === patientId;
  const p = await prisma.patient.findFirst({ where: { AND: [{ id: patientId }, patientScopeWhere(auth)] }, select: { id: true } });
  return !!p;
}

/** Throws 404 (not 403) when the caller may not access the patient, to avoid leaking existence. */
export async function assertPatientAccess(auth: AuthContext, patientId: string) {
  const patient = await prisma.patient.findFirst({ where: { AND: [{ id: patientId }, patientScopeWhere(auth)] } });
  if (!patient) throw notFound('PATIENT_NOT_FOUND');
  return patient;
}

export async function accessiblePatientIds(auth: AuthContext): Promise<string[]> {
  if (auth.role === 'MOTHER') return auth.patientId ? [auth.patientId] : [];
  const rows = await prisma.patient.findMany({ where: patientScopeWhere(auth), select: { id: true } });
  return rows.map((r) => r.id);
}
