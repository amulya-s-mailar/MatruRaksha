import type { ReminderDto } from '@matruraksha/shared';

export type Reminder = Pick<ReminderDto, 'id' | 'patientId' | 'type' | 'title' | 'notes' | 'scheduleType' | 'timeOfDay' | 'startDate' | 'endDate' | 'nextDueAt' | 'status' | 'snoozedUntil' | 'lastCompletedAt'> & Partial<ReminderDto>;

/** First occurrence of HH:MM (device local time) on/after the start date. */
export function firstDue(startDate: string, timeOfDay: string): string {
  const [h, m] = timeOfDay.split(':').map(Number);
  const d = new Date(`${startDate}T00:00:00`);
  d.setHours(h!, m!, 0, 0);
  return d.toISOString();
}

export function nextAfter(r: Reminder, after: Date): string | null {
  if (r.scheduleType === 'ONCE') return null;
  const step = r.scheduleType === 'DAILY' ? 1 : 7;
  const d = new Date(r.nextDueAt);
  while (d <= after) d.setDate(d.getDate() + step);
  if (r.endDate && d > new Date(`${r.endDate}T23:59:59`)) return null;
  return d.toISOString();
}

export const effectiveDue = (r: Reminder) => r.snoozedUntil && new Date(r.snoozedUntil) > new Date(r.nextDueAt) ? r.snoozedUntil : r.nextDueAt;
export const isDue = (r: Reminder, now = new Date()) => r.status === 'ACTIVE' && new Date(effectiveDue(r)) <= now;

export function applyAction(r: Reminder, action: 'DONE' | 'SNOOZED' | 'SKIPPED', now = new Date()): Reminder {
  if (action === 'SNOOZED') return { ...r, snoozedUntil: new Date(now.getTime() + 60 * 60_000).toISOString() };
  const next = nextAfter(r, now);
  return {
    ...r,
    snoozedUntil: null,
    lastCompletedAt: action === 'DONE' ? now.toISOString() : r.lastCompletedAt,
    nextDueAt: next ?? r.nextDueAt,
    status: next ? r.status : 'COMPLETED',
  };
}
