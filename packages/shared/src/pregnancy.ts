/**
 * Pregnancy date helpers.
 * EDD uses Naegele's rule (LMP + 280 days), the standard obstetric convention.
 * An EDD confirmed by ultrasound / health worker should always override the LMP estimate.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
export const PREGNANCY_DAYS = 280;

function parseDateOnly(value: string | Date): Date {
  if (value instanceof Date) return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) throw new Error(`Invalid date: ${value}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

export function toDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function eddFromLmp(lmp: string | Date): string {
  const d = parseDateOnly(lmp);
  return toDateOnly(new Date(d.getTime() + PREGNANCY_DAYS * DAY_MS));
}

export function lmpFromEdd(edd: string | Date): string {
  const d = parseDateOnly(edd);
  return toDateOnly(new Date(d.getTime() - PREGNANCY_DAYS * DAY_MS));
}

export interface GestationalAge {
  weeks: number;
  days: number;
  /** Days remaining until EDD (negative when past EDD). */
  daysToEdd: number;
  trimester: 1 | 2 | 3;
}

/** Gestational age from EDD (preferred) or LMP. Returns null when neither is available or the date is implausible. */
export function gestationalAge(opts: { edd?: string | null; lmp?: string | null }, now: Date = new Date()): GestationalAge | null {
  const lmp = opts.edd ? lmpFromEdd(opts.edd) : opts.lmp ?? null;
  if (!lmp) return null;
  const lmpDate = parseDateOnly(lmp);
  const today = parseDateOnly(now);
  const totalDays = Math.floor((today.getTime() - lmpDate.getTime()) / DAY_MS);
  if (totalDays < 0 || totalDays > 45 * 7) return null;
  const weeks = Math.floor(totalDays / 7);
  const days = totalDays % 7;
  const daysToEdd = PREGNANCY_DAYS - totalDays;
  const trimester: 1 | 2 | 3 = weeks < 13 ? 1 : weeks < 28 ? 2 : 3;
  return { weeks, days, daysToEdd, trimester };
}

/** The next 9th of the month on/after `from` — PMSMA (Pradhan Mantri Surakshit Matritva Abhiyan) day. */
export function nextPmsmaDate(from: Date = new Date()): string {
  const d = parseDateOnly(from);
  const candidate = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 9));
  if (candidate.getTime() < d.getTime()) candidate.setUTCMonth(candidate.getUTCMonth() + 1);
  return toDateOnly(candidate);
}
