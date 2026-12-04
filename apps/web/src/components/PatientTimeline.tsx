import type { AncVisitDto, AshaVisitDto, CheckinDto, PmsmaVisitDto, ReferralDto, VaccinationDto } from '@matruraksha/shared';
import { Activity, Baby, ClipboardCheck, Hospital, ShieldPlus, Siren, Syringe } from 'lucide-react';
import { Link } from 'react-router';
import { useLocalList } from '../hooks/useLocal';
import { useT } from '../i18n';
import { fmtDate, fmtDateTime } from '../lib/format';
import type { LocalEvent } from '../lib/sos/service';
import { Badge, Card, Empty, RiskBadge, SyncBadge } from './ui';
import type { SyncStatus } from '../lib/store/records';

interface Item {
  key: string;
  at: string;
  icon: typeof Activity;
  title: string;
  sub?: string;
  badge?: React.ReactNode;
  sync: SyncStatus;
  to?: string;
}

/** Unified chronological record for one patient — works entirely from the on-device database. */
export function PatientTimeline({ patientId, linkBase }: { patientId: string; linkBase: string }) {
  const { t, lang } = useT();
  const o = { patientId };
  const checkins = useLocalList<CheckinDto>('checkin', o);
  const visits = useLocalList<AshaVisitDto>('ashaVisit', o);
  const anc = useLocalList<AncVisitDto>('ancVisit', o);
  const vacc = useLocalList<VaccinationDto>('vaccination', o);
  const pmsma = useLocalList<PmsmaVisitDto>('pmsmaVisit', o);
  const refs = useLocalList<ReferralDto>('referral', o);
  const sos = useLocalList<LocalEvent>('emergencyEvent', o);
  const items: Item[] = [
    ...(checkins.data ?? []).map((r) => ({ key: r.id, at: r.data.recordedAt, icon: Activity, title: t('timeline.event.checkin'), sub: r.data.source === 'ASHA_VISIT' ? t('nav.asha') : undefined, badge: <RiskBadge level={r.data.risk?.level} />, sync: r.syncStatus, to: `${linkBase}/checkin/${r.id}` })),
    ...(visits.data ?? []).map((r) => ({ key: r.id, at: r.data.visitDate, icon: ClipboardCheck, title: t('timeline.event.ashaVisit'), sub: `${t(`visit.type.${r.data.visitType}`)}${r.data.observations ? ` · ${r.data.observations}` : ''}`, sync: r.syncStatus })),
    ...(anc.data ?? []).map((r) => ({ key: r.id, at: r.data.completedDate ?? r.data.scheduledDate ?? r.createdAt, icon: Baby, title: t('timeline.event.anc', { n: r.data.visitNumber }), sub: r.data.facility ?? undefined, badge: <Badge tone={r.data.status === 'COMPLETED' ? 'green' : 'neutral'}>{t(`status.${r.data.status}`)}</Badge>, sync: r.syncStatus })),
    ...(vacc.data ?? []).map((r) => ({ key: r.id, at: r.data.givenDate ?? r.data.dueDate ?? r.createdAt, icon: Syringe, title: t('timeline.event.vaccination', { v: t(`vaccine.${r.data.vaccine}`) }), badge: <Badge tone={r.data.status === 'COMPLETED' ? 'green' : 'neutral'}>{t(`status.${r.data.status}`)}</Badge>, sync: r.syncStatus })),
    ...(pmsma.data ?? []).map((r) => ({ key: r.id, at: r.data.attendedDate ?? r.data.scheduledDate, icon: ShieldPlus, title: t('timeline.event.pmsma'), sub: r.data.facility ?? undefined, badge: <Badge tone={r.data.status === 'COMPLETED' ? 'green' : 'neutral'}>{t(`status.${r.data.status}`)}</Badge>, sync: r.syncStatus })),
    ...(refs.data ?? []).map((r) => ({ key: r.id, at: r.data.referredAt, icon: Hospital, title: t('timeline.event.referral'), sub: r.data.reason, badge: <Badge tone={r.data.urgency === 'EMERGENCY' ? 'red' : 'neutral'}>{t(`referral.status.${r.data.status}`)}</Badge>, sync: r.syncStatus })),
    ...(sos.data ?? []).map((r) => ({ key: r.id, at: r.data.triggeredAt, icon: Siren, title: t('timeline.event.sos'), badge: <Badge tone="red">{t(`sosStatus.${r.data.status}`)}</Badge>, sync: r.syncStatus, to: linkBase === '/mother' ? `/mother/sos/${r.id}` : undefined })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  if (!items.length) return <Empty>{t('common.noData')}</Empty>;
  return (
    <ol className="space-y-2">
      {items.map((i) => {
        const body = (
          <Card className="flex gap-3">
            <i.icon className="mt-1 size-5 shrink-0 text-brand-700" aria-hidden />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold">{i.title}</p>
                {i.badge}
              </div>
              {i.sub && <p className="truncate text-sm text-muted">{i.sub}</p>}
              <div className="mt-1 flex items-center justify-between">
                <span className="text-xs text-muted">{i.at.length === 10 ? fmtDate(i.at, lang) : fmtDateTime(i.at, lang)}</span>
                <SyncBadge status={i.sync} />
              </div>
            </div>
          </Card>
        );
        return <li key={i.key}>{i.to ? <Link to={i.to}>{body}</Link> : body}</li>;
      })}
    </ol>
  );
}
