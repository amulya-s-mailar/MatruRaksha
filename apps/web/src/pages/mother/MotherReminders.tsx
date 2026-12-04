import { REMINDER_SCHEDULES, REMINDER_TYPES, type ReminderLogDto, type ReminderSchedule, type ReminderType } from '@matruraksha/shared';
import { useEffect, useState } from 'react';
import { Badge, Banner, Button, Card, Empty, Field, Input, Modal, PageHeader, Select, SyncBadge } from '../../components/ui';
import { useLocalList, useMyPatientId } from '../../hooks/useLocal';
import { useT } from '../../i18n';
import { fmtDateTime, todayDate } from '../../lib/format';
import { nowIso, uuid } from '../../lib/ids';
import { notificationPermission, requestNotificationPermission, scheduleReminders } from '../../lib/notifications';
import { invalidateLocal } from '../../lib/queryClient';
import { applyAction, effectiveDue, firstDue, isDue, type Reminder } from '../../lib/reminders';
import { saveLocal } from '../../lib/store/records';
import { syncNow } from '../../lib/sync/engine';

export function ReminderList({ patientId, canAdd = true }: { patientId: string; canAdd?: boolean }) {
  const { t, lang } = useT();
  const list = useLocalList<Reminder>('reminder', { patientId, order: 'asc' });
  const logs = useLocalList<ReminderLogDto>('reminderLog', { patientId });
  const [perm, setPerm] = useState<string>('granted');
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    void notificationPermission().then(setPerm);
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  const reminders = (list.data ?? []).map((r) => ({ ...r.data, _sync: r.syncStatus }));
  useEffect(() => {
    void scheduleReminders(reminders, (r) => ({ title: t(`reminders.type.${r.type}`), body: r.title }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.data, lang]);

  const act = async (r: Reminder, action: 'DONE' | 'SNOOZED' | 'SKIPPED') => {
    await saveLocal('reminder', applyAction(r, action));
    await saveLocal('reminderLog', { id: uuid(), reminderId: r.id, patientId: r.patientId, action, at: nowIso() });
    await invalidateLocal();
    void syncNow();
  };
  const toggle = async (r: Reminder) => {
    await saveLocal('reminder', { ...r, status: r.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE' });
    await invalidateLocal();
  };

  const since = Date.now() - 30 * 86400_000;
  const ifaIds = new Set(reminders.filter((r) => r.type === 'IFA').map((r) => r.id));
  const ifaLogs = (logs.data ?? []).map((l) => l.data).filter((l) => ifaIds.has(l.reminderId) && new Date(l.at).getTime() > since);
  const taken = ifaLogs.filter((l) => l.action === 'DONE').length;
  const due = ifaLogs.length;
  const dueNow = reminders.filter((r) => isDue(r, now));
  const upcoming = reminders.filter((r) => !isDue(r, now) && r.status !== 'COMPLETED');

  const Row = ({ r }: { r: Reminder & { _sync: 'pending' | 'synced' | 'conflict' | 'rejected' } }) => (
    <Card className="space-y-2">
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <p className="font-bold">{r.title}</p>
          <p className="text-sm text-muted">{t(`reminders.type.${r.type}`)} · {t(`reminders.schedule.${r.scheduleType}`)} · {r.timeOfDay}</p>
          <p className="text-sm">{r.snoozedUntil && new Date(r.snoozedUntil) > now ? t('reminders.snoozedUntil', { time: fmtDateTime(r.snoozedUntil, lang) }) : t('reminders.nextDue', { time: fmtDateTime(effectiveDue(r), lang) })}</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          {r.status !== 'ACTIVE' && <Badge>{t(r.status === 'PAUSED' ? 'reminders.paused' : 'reminders.completed')}</Badge>}
          <SyncBadge status={r._sync} />
        </div>
      </div>
      {isDue(r, now) && (
        <div className="grid grid-cols-3 gap-2">
          <Button size="sm" onClick={() => void act(r, 'DONE')}>{t('reminders.markDone')}</Button>
          <Button size="sm" variant="secondary" onClick={() => void act(r, 'SNOOZED')}>{t('reminders.snooze')}</Button>
          <Button size="sm" variant="outline" onClick={() => void act(r, 'SKIPPED')}>{t('reminders.skip')}</Button>
        </div>
      )}
      {r.status !== 'COMPLETED' && <button className="text-sm font-semibold text-brand-700" onClick={() => void toggle(r)}>{r.status === 'ACTIVE' ? t('reminders.pause') : t('reminders.resume')}</button>}
    </Card>
  );

  return (
    <div className="space-y-4">
      {perm !== 'granted' && (
        <Banner tone="warn" action={<Button size="sm" variant="secondary" onClick={async () => { await requestNotificationPermission(); setPerm(await notificationPermission()); }}>{t('settings.request')}</Button>}>
          {t('reminders.notificationsDenied')}
        </Banner>
      )}
      {due > 0 && <p className="text-sm font-semibold text-brand-800">{t('reminders.adherence', { taken, due })}</p>}
      {canAdd && <Button block variant="secondary" onClick={() => setOpen(true)}>+ {t('reminders.add')}</Button>}
      {dueNow.length > 0 && <h2 className="text-lg font-bold text-amber-800">{t('reminders.due')}</h2>}
      {dueNow.map((r) => <Row key={r.id} r={r} />)}
      <h2 className="text-lg font-bold">{t('reminders.upcoming')}</h2>
      {upcoming.length === 0 ? <Empty>{t('home.noReminders')}</Empty> : upcoming.map((r) => <Row key={r.id} r={r} />)}
      <AddReminder open={open} onClose={() => setOpen(false)} patientId={patientId} />
    </div>
  );
}

export function AddReminder({ open, onClose, patientId, preset }: { open: boolean; onClose: () => void; patientId: string; preset?: Partial<{ type: ReminderType; title: string; startDate: string; scheduleType: ReminderSchedule }> }) {
  const { t } = useT();
  const [type, setType] = useState<ReminderType>(preset?.type ?? 'IFA');
  const [title, setTitle] = useState(preset?.title ?? '');
  const [schedule, setSchedule] = useState<ReminderSchedule>(preset?.scheduleType ?? 'DAILY');
  const [time, setTime] = useState('08:00');
  const [start, setStart] = useState(preset?.startDate ?? todayDate());
  const save = async () => {
    let next = firstDue(start, time);
    if (schedule !== 'ONCE') while (new Date(next) < new Date()) next = new Date(new Date(next).getTime() + (schedule === 'DAILY' ? 1 : 7) * 86400_000).toISOString();
    await saveLocal('reminder', { id: uuid(), patientId, type, title: title.trim() || t(`reminders.type.${type}`), notes: null, scheduleType: schedule, timeOfDay: time, startDate: start, endDate: null, nextDueAt: next, status: 'ACTIVE', snoozedUntil: null, lastCompletedAt: null });
    await invalidateLocal();
    void syncNow();
    onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title={t('reminders.add')}>
      <div className="space-y-3">
        <Field label={t('reminders.type')}><Select value={type} onChange={(e) => setType(e.target.value as ReminderType)}>{REMINDER_TYPES.map((x) => <option key={x} value={x}>{t(`reminders.type.${x}`)}</option>)}</Select></Field>
        <Field label={t('reminders.titleField')}><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t(`reminders.type.${type}`)} maxLength={120} /></Field>
        <Field label={t('reminders.schedule')}><Select value={schedule} onChange={(e) => setSchedule(e.target.value as ReminderSchedule)}>{REMINDER_SCHEDULES.map((x) => <option key={x} value={x}>{t(`reminders.schedule.${x}`)}</option>)}</Select></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('reminders.time')}><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
          <Field label={t('reminders.startDate')}><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        </div>
        <Button block onClick={() => void save()}>{t('common.save')}</Button>
      </div>
    </Modal>
  );
}

export function MotherReminders() {
  const { t } = useT();
  const pid = useMyPatientId();
  return (
    <div>
      <PageHeader title={t('reminders.title')} />
      {pid && <ReminderList patientId={pid} />}
    </div>
  );
}
