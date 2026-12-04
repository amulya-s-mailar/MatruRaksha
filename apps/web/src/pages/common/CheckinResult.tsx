import { SYMPTOM_CODES, type CheckinDto } from '@matruraksha/shared';
import { Phone, Siren } from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import { Banner, Button, Card, SyncBadge, cx } from '../../components/ui';
import { useLocalRecord } from '../../hooks/useLocal';
import { useT } from '../../i18n';
import { useSession } from '../../lib/auth/session';
import { fmtDateTime } from '../../lib/format';
import { callEmergency } from '../../lib/sos/service';

type LocalCheckin = CheckinDto & { risk: CheckinDto['risk'] & { followUps?: string[]; ruleSetReviewed?: boolean } };

export function RiskPanel({ c }: { c: LocalCheckin }) {
  const { t, lang } = useT();
  const r = c.risk;
  if (!r) return null;
  const signLabel = (d: { code: string; value?: number | string }) =>
    (SYMPTOM_CODES as readonly string[]).includes(d.code)
      ? t(`symptom.${d.code}`)
      : d.code.startsWith('bp_')
        ? `${t('checkin.bp')}: ${c.observations?.bpSystolic ?? '–'}/${c.observations?.bpDiastolic ?? '–'}`
        : d.code.startsWith('temp_')
          ? `${t('checkin.temperature')}: ${d.value}`
          : t('risk.reason.SWELLING_WITH_HEADACHE');
  const tone = r.level === 'RED' ? 'bg-red-600 text-white' : r.level === 'YELLOW' ? 'bg-amber-100 text-amber-950 ring-1 ring-amber-300' : 'bg-emerald-50 text-emerald-950 ring-1 ring-emerald-200';
  return (
    <div className="space-y-3">
      <div className={cx('rounded-2xl p-5', tone)}>
        <p className="text-sm font-bold uppercase tracking-wide opacity-80">{t(`risk.${r.level}`)}</p>
        <h2 className="mt-1 text-2xl font-bold leading-snug">{t(`risk.title.${r.level}`)}</h2>
        <p className="mt-2 text-sm opacity-90">{t('risk.assessedAt', { time: fmtDateTime(r.assessedAt, lang) })}</p>
      </div>
      <Card className="space-y-3">
        {r.detectedSigns.length > 0 && (
          <div>
            <h3 className="font-bold">{t('risk.detected')}</h3>
            <ul className="mt-1 flex flex-wrap gap-2">
              {r.detectedSigns.map((d) => (
                <li key={d.code} className="rounded-full bg-canvas px-3 py-1 text-sm font-semibold">
                  {signLabel(d)}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div>
          <h3 className="font-bold">{t('risk.reasons')}</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5">{r.reasons.map((k) => <li key={k}>{t(k)}</li>)}</ul>
        </div>
        <div>
          <h3 className="font-bold">{t('risk.nextAction')}</h3>
          <p>{t(r.recommendedAction)}</p>
          {(r.followUps ?? []).map((f) => <p key={f} className="mt-1 text-sm text-muted">• {t(f)}</p>)}
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-muted">{t('risk.escalation')}</span>
          <span className="font-semibold">{t(`risk.escalation.${r.escalationStatus}`)}</span>
        </div>
      </Card>
      <p className="rounded-xl bg-canvas p-3 text-sm text-muted">{t('risk.disclaimer')}</p>
      {r.ruleSetReviewed === false || r.ruleSetVersion.includes('draft') ? <p className="text-xs text-muted">{t('risk.pendingReview')} ({r.ruleSetVersion})</p> : null}
    </div>
  );
}

export function CheckinResult() {
  const { t } = useT();
  const { id } = useParams();
  const nav = useNavigate();
  const role = useSession((s) => s.user?.role);
  const rec = useLocalRecord<LocalCheckin>('checkin', id);
  if (!rec.data) return null;
  const c = rec.data.data;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t('checkin.title')}</h1>
        <SyncBadge status={rec.data.syncStatus} />
      </div>
      <Banner tone={rec.data.syncStatus === 'synced' ? 'success' : 'info'}>{rec.data.syncStatus === 'synced' ? t('checkin.savedOnline') : t('checkin.savedOffline')}</Banner>
      {c.risk?.level === 'RED' && (
        <div className="space-y-2">
          <Button block size="lg" variant="danger" onClick={() => void callEmergency()}><Phone className="size-5" aria-hidden />{t('sos.call108')}</Button>
          {role === 'MOTHER' && <Button block size="lg" variant="outline" onClick={() => nav('/mother/sos')}><Siren className="size-5" aria-hidden />{t('sos.title')}</Button>}
        </div>
      )}
      <RiskPanel c={c} />
      <Button block variant="secondary" onClick={() => nav(role === 'ASHA' ? `/asha/patients/${c.patientId}` : '/mother')}>{t('common.done')}</Button>
    </div>
  );
}
