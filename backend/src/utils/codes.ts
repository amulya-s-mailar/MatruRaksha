import { randomInt } from 'node:crypto';
import { prisma } from '../database/prisma';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I to avoid confusion when read aloud

function randomCode(len: number): string {
  let s = '';
  for (let i = 0; i < len; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return s;
}

export async function generatePatientCode(): Promise<string> {
  for (let i = 0; i < 10; i++) {
    const code = `MR-${randomCode(6)}`;
    const exists = await prisma.patient.findUnique({ where: { patientCode: code }, select: { id: true } });
    if (!exists) return code;
  }
  throw new Error('Could not generate unique patient code');
}

export async function generateAshaCode(): Promise<string> {
  for (let i = 0; i < 10; i++) {
    const code = `ASHA-${randomCode(5)}`;
    const exists = await prisma.aSHAWorker.findUnique({ where: { ashaCode: code }, select: { id: true } });
    if (!exists) return code;
  }
  throw new Error('Could not generate unique ASHA code');
}
