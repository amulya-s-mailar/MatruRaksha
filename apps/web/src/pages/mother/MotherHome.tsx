import { gestationalAge, type AshaWorkerDto, type CheckinDto, type PatientDto, type PregnancyDto } from '@matruraksha/shared';
import { Bell, ChevronRight, HeartPulse, Phone, Siren } from 'lucide-react';
import { Link } from 'react-router';
import { Button, Card, RiskBadge } from '../../components/ui';
import { useLocalList, useLocalRecord, useMyPatientId } from '../../hooks/useLocal';
import { useT } from '../../i18n';
import { fmtDate, fmtDateTime } from '../../lib/format';
import { effectiveDue, isDue, type Reminder } from '../../lib/reminders';
import { dial } from '../../lib/sos/service';

export function MotherHome() {
  const { t, lang } = useT();
  const pid = useMyPatientId() ?? '__none__';
  const patient = useLocalRecord<PatientDto>('patient', pid);
  const pregs = useLocalList<PregnancyDto>('pregnancy', { patientId: pid });
  const checkins = useLocalList<CheckinDto>('checkin', { patientId: pid, limit: 1 });
  const reminders = useLocalList<Reminder>('reminder', { patientId: pid, order: 'asc' });
  const asha = useLocalRecord<AshaWorkerDto>('ashaWorker', patient.data?.data.assignedAshaId);
  const preg = pregs.data?.find((p) => p.data.status === 'ACTIVE')?.data;
  const ga = preg ? gestationalAge({ edd: preg.eddDate, lmp: preg.lmpDate }) : null;
  const active = (reminders.data ?? []).map((r) => r.data).filter((r) => r.status === 'ACTIVE').sort((a, b) => effectiveDue(a).localeCompare(effectiveDue(b)));
  const next = active[0];
  const last = checkins.data?.[0]?.data;
  const name = patient.data?.data.name ?? '';

  return (
    <div className="space-y-4">
      <div>
        <p className="text-muted">{t('home.greeting', { name: name.split(' ').slice(-1)[0] ?? name })}</p>
        {ga ? (
          <div className="mt-1">
            <h1 className="text-2xl font-bold">{t('home.pregnancyWeek', { weeks: ga.weeks })}</h1>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-brand-100" aria-hidden>
              <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.min(100, (ga.weeks / 40) * 100)}%` }} />
            </div>
            <p className="mt-1 text-sm text-muted">
              {t('home.trimester', { n: ga.trimester })} · {ga.daysToEdd >= 0 ? t('home.daysToEdd', { days: ga.daysToEdd }) : t('home.pastEdd')} · {fmtDate(preg?.eddDate, lang)}
            </p>
          </div>
        ) : (
          <Link to="/mother/profile" className="mt-1 block text-xl font-bold text-brand-700">{t('home.noPregnancy')} →</Link>
        )}
      </div>

      <Link to="/mother/sos" className="flex items-center gap-4 rounded-2xl bg-red-600 p-5 text-white shadow-md">
        <span className="flex size-16 items-center justify-center rounded-full bg-white/15"><Siren className="size-9" aria-hidden /></span>
        <span className="flex-1">
          <span className="block text-2xl font-black tracking-wide">SOS</span>
          <span className="text-[15px] text-white/90">{t('home.sosHint')}</span>
        </span>
        <ChevronRight className="size-6" aria-hidden />
      </Link>

      <Link to="/mother/checkin" className="block">
        <Card className="flex items-center gap-4 border-brand-200 bg-brand-50">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-700 text-white"><HeartPulse className="size-8" aria-hidden /></span>
          <span className="flex-1">
            <span className="block text-xl font-bold text-brand-900">{t('home.checkinCta')}</span>
            <span className="text-sm text-brand-800">{t('home.checkinSub')}</span>
          </span>
          <ChevronRight className="size-6 text-brand-700" aria-hidden />
        </Card>
      </Link>

      <Link to="/mother/reminders" className="block">
        <Card className="flex items-center gap-4">
          <Bell className={`size-8 ${next && isDue(next) ? 'text-amber-600' : 'text-brand-700'}`} aria-hidden />
          <span className="flex-1">
            <span className="block text-sm text-muted">{t('home.nextReminder')}</span>
            <span className="block font-semibold">{next ? `${t(`reminders.type.${next.type}`)} · ${fmtDateTime(effectiveDue(next), lang)}` : t('home.noReminders')}</span>
          </span>
          <ChevronRight className="size-5 text-muted" aria-hidden />
        </Card>
      </Link>

      <Card className="flex items-center gap-4">
        <span className="flex-1">
          <span className="block text-sm text-muted">{t('nav.asha')}</span>
          <span className="block font-semibold">{asha.data ? asha.data.data.name : t('sos.noAsha')}</span>
        </span>
        {asha.data && <Button variant="secondary" onClick={() => void dial(asha.data!.data.phone)}><Phone className="size-5" aria-hidden />{t('home.callAsha')}</Button>}
      </Card>

      <Link to={last ? `/mother/checkin/${last.id}` : '/mother/checkin'} className="block">
        <Card className="flex items-center gap-4">
          <span className="flex-1">
            <span className="block text-sm text-muted">{t('home.lastCheckin')}</span>
            <span className="block font-semibold">{last ? fmtDateTime(last.recordedAt, lang) : t('home.noCheckin')}</span>
          </span>
          {last?.risk && <RiskBadge level={last.risk.level} />}
        </Card>
      </Link>
      <p className="text-center text-xs text-muted">{t('app.screeningNotice')}</p>
    </div>
  );
}
