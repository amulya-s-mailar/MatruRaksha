import type { AshaVisitDto, CheckinDto, PatientDto } from '@matruraksha/shared';
import { ChevronRight, Phone, UserPlus } from 'lucide-react';
import { Link } from 'react-router';
import { Button, Card, Empty, RiskBadge, Stat } from '../../components/ui';
import { useLocalList } from '../../hooks/useLocal';
import { useT } from '../../i18n';
import { useSession } from '../../lib/auth/session';
import { fmtDate, fmtDateTime, todayDate } from '../../lib/format';
import { dial } from '../../lib/sos/service';
import { useActiveSos } from '../../layouts/AshaLayout';

export function AshaDashboard() {
  const { t, lang } = useT();
  const user = useSession((s) => s.user);
  const patients = useLocalList<PatientDto>('patient', { order: 'asc' });
  const ids = (patients.data ?? []).map((p) => p.id);
  const visits = useLocalList<AshaVisitDto>('ashaVisit', { patientIds: ids }, ids.length > 0);
  const checkins = useLocalList<CheckinDto>('checkin', { patientIds: ids, limit: 200 }, ids.length > 0);
  const sos = useActiveSos();
  const list = (patients.data ?? []).map((p) => p.data);
  const count = (l: string | null) => list.filter((p) => (p.latestRiskLevel ?? null) === l).length;
  const byId = new Map(list.map((p) => [p.id, p]));

  const weekAhead = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);
  const last = new Map<string, AshaVisitDto>();
  for (const v of (visits.data ?? []).map((r) => r.data)) if (!last.has(v.patientId) || last.get(v.patientId)!.visitDate < v.visitDate) last.set(v.patientId, v);
  const due = list.filter((p) => {
    const v = last.get(p.id);
    return !v || (v.nextVisitDate && v.nextVisitDate <= weekAhead) || new Date(v.visitDate).getTime() < Date.now() - 30 * 86400_000;
  });
  const recentRed = (checkins.data ?? []).map((r) => r.data).filter((c) => c.risk?.level === 'RED' && new Date(c.recordedAt).getTime() > Date.now() - 7 * 86400_000);

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-muted">{t('home.greeting', { name: user?.name ?? '' })}</p>
          <h1 className="text-2xl font-bold">{t('ashaDash.title')}</h1>
        </div>
        <Link to="/asha/patients/new"><Button size="sm" variant="secondary"><UserPlus className="size-4" aria-hidden />{t('common.add')}</Button></Link>
      </div>

      <section>
        <h2 className="mb-2 text-lg font-bold text-red-700">{t('ashaDash.activeSos')}</h2>
        {(sos.data ?? []).length === 0 ? <Empty>{sos.isError ? t('common.onlineOnly') : t('ashaDash.noActiveSos')}</Empty> : (
          <div className="space-y-2">
            {sos.data!.map((e) => (
              <Card key={e.id} className="border-2 border-red-600 bg-red-50">
                <div className="flex items-center justify-between">
                  <p className="text-lg font-bold text-red-800">{t('ashaDash.sosFrom', { name: e.patient.name })}</p>
                  <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">{t(`sosStatus.${e.status}`)}</span>
                </div>
                <p className="text-sm text-red-900">{e.patient.patientCode} · {e.patient.village} · {fmtDateTime(e.triggeredAt, lang)}</p>
                <div className="mt-2 flex gap-2">
                  <Button size="sm" variant="danger" onClick={() => void dial(e.patient.phone)}><Phone className="size-4" aria-hidden />{t('ashaDash.callPatient')}</Button>
                  <Link to="/asha/alerts"><Button size="sm" variant="outline">{t('common.details')}</Button></Link>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label={t('ashaDash.highRisk')} value={count('RED')} tone="red" />
        <Stat label={t('ashaDash.warning')} value={count('YELLOW')} tone="yellow" />
        <Stat label={t('ashaDash.normal')} value={count('GREEN')} tone="green" />
        <Stat label={t('ashaDash.unassessed')} value={count(null)} />
      </section>

      <section>
        <h2 className="mb-2 text-lg font-bold">{t('ashaDash.recentRed')}</h2>
        {recentRed.length === 0 ? <Empty>{t('common.noData')}</Empty> : recentRed.map((c) => (
          <Link key={c.id} to={`/asha/checkin/${c.id}`} className="mb-2 block">
            <Card className="flex items-center gap-3 border-red-200">
              <span className="flex-1"><span className="font-semibold">{t('ashaDash.redAlertFrom', { name: byId.get(c.patientId)?.name ?? '' })}</span><span className="block text-sm text-muted">{fmtDateTime(c.recordedAt, lang)}</span></span>
              <RiskBadge level="RED" />
            </Card>
          </Link>
        ))}
      </section>

      <section>
        <h2 className="mb-2 text-lg font-bold">{t('ashaDash.dueVisits')}</h2>
        {due.length === 0 ? <Empty>{t('ashaDash.noDueVisits')}</Empty> : due.map((p) => {
          const v = last.get(p.id);
          return (
            <Link key={p.id} to={`/asha/patients/${p.id}`} className="mb-2 block">
              <Card className="flex items-center gap-3">
                <span className="flex-1">
                  <span className="font-semibold">{p.name}</span>
                  <span className="block text-sm text-muted">{p.village} · {v?.nextVisitDate ? `${t('visit.nextVisit')}: ${fmtDate(v.nextVisitDate, lang)}${v.nextVisitDate < todayDate() ? ' ⚠' : ''}` : '—'}</span>
                </span>
                <RiskBadge level={p.latestRiskLevel} />
                <ChevronRight className="size-5 text-muted" aria-hidden />
              </Card>
            </Link>
          );
        })}
      </section>
    </div>
  );
}
