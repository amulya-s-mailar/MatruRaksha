import { EMERGENCY_TYPES, osmLink, type EmergencyType } from '@matruraksha/shared';
import { useQuery } from '@tanstack/react-query';
import { MapPin, MessageSquare, Phone, RefreshCw, ShieldCheck, UserRound } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { SosHoldButton } from '../../components/SosHoldButton';
import { Badge, Banner, Button, Card, Modal, SyncBadge, Textarea, cx } from '../../components/ui';
import { useLocalList, useLocalRecord, useMyPatientId } from '../../hooks/useLocal';
import { useT } from '../../i18n';
import { fmtDateTime, fmtTime } from '../../lib/format';
import { isNative } from '../../lib/platform';
import { MatruSos } from '../../lib/sos/native';
import { callEmergency, cancelSos, dial, openSmsComposer, retryFailed, smsCapability, sosContext, triggerSos, type LocalAttempt, type LocalEvent } from '../../lib/sos/service';

export function SosScreen() {
  const { id } = useParams();
  return id ? <SosStatus eventId={id} /> : <SosTrigger />;
}

function useSosContext() {
  const patientId = useMyPatientId();
  return useQuery({ queryKey: ['local', 'sosContext', patientId], queryFn: () => sosContext(patientId!), enabled: !!patientId });
}

function SosTrigger() {
  const { t } = useT();
  const nav = useNavigate();
  const patientId = useMyPatientId();
  const ctx = useSosContext();
  const [type, setType] = useState<EmergencyType>('GENERAL');
  const [busy, setBusy] = useState(false);
  const activate = async () => {
    if (!patientId || busy) return;
    setBusy(true);
    const id = await triggerSos(patientId, type);
    nav(`/mother/sos/${id}`, { replace: true });
  };
  return (
    <div className="space-y-5">
      <h1 className="text-center text-2xl font-bold text-red-700">{t('sos.title')}</h1>
      <SosHoldButton onActivate={() => void activate()} disabled={busy || !patientId} />
      <div>
        <p className="mb-2 text-sm font-semibold text-muted">{t('sos.whatHappening')}</p>
        <div className="flex flex-wrap gap-2">
          {EMERGENCY_TYPES.map((e) => (
            <button key={e} onClick={() => setType(e)} aria-pressed={type === e}
              className={cx('min-h-11 rounded-full px-4 text-sm font-semibold', type === e ? 'bg-red-600 text-white' : 'bg-white ring-1 ring-line')}>
              {t(`sos.type.${e}`)}
            </button>
          ))}
        </div>
      </div>
      <Call108 />
      <RecipientsCard ctx={ctx.data} />
      <p className="text-center text-sm text-muted">{t('sos.phoneOffNote')}</p>
    </div>
  );
}

function Call108({ eventId }: { eventId?: string }) {
  const { t } = useT();
  return (
    <button onClick={() => void callEmergency(eventId)} className="flex min-h-16 w-full items-center gap-4 rounded-2xl border-2 border-red-600 bg-white px-5 text-left">
      <span className="flex size-12 items-center justify-center rounded-full bg-red-600 text-white"><Phone className="size-6" aria-hidden /></span>
      <span>
        <span className="block text-xl font-bold text-red-700">{t('sos.call108')}</span>
        <span className="text-sm text-muted">{t('sos.call108Sub')}</span>
      </span>
    </button>
  );
}

function RecipientsCard({ ctx }: { ctx: Awaited<ReturnType<typeof sosContext>> | undefined }) {
  const { t } = useT();
  if (!ctx) return null;
  return (
    <Card>
      <h2 className="mb-2 font-bold">{t('sos.contacts')}</h2>
      {ctx.contacts.filter((c) => c.notifyOnSos).length === 0 && <Banner tone="warn">{t('sos.noContacts')}</Banner>}
      <ul className="divide-y divide-line">
        {ctx.contacts.filter((c) => c.notifyOnSos).map((c) => (
          <li key={c.id} className="flex items-center gap-3 py-2">
            <UserRound className="size-5 text-muted" aria-hidden />
            <span className="flex-1"><span className="font-semibold">{c.name}</span> <span className="text-sm text-muted">· {t(`contacts.relation.${c.relation}`)}</span></span>
            <Button size="sm" variant="secondary" onClick={() => void dial(c.phone)}><Phone className="size-4" aria-hidden />{t('common.call')}</Button>
          </li>
        ))}
        <li className="flex items-center gap-3 py-2">
          <ShieldCheck className="size-5 text-brand-700" aria-hidden />
          <span className="flex-1">
            <span className="text-sm text-muted">{t('sos.assignedAsha')}: </span>
            <span className="font-semibold">{ctx.asha ? `${ctx.asha.name} (${ctx.asha.ashaCode})` : t('sos.noAsha')}</span>
          </span>
          {ctx.asha && <Button size="sm" variant="secondary" onClick={() => void dial(ctx.asha!.phone)}><Phone className="size-4" aria-hidden />{t('common.call')}</Button>}
        </li>
      </ul>
    </Card>
  );
}

function SosStatus({ eventId }: { eventId: string }) {
  const { t, lang } = useT();
  const nav = useNavigate();
  const ev = useLocalRecord<LocalEvent>('emergencyEvent', eventId);
  const attempts = useLocalList<LocalAttempt>('emergencyDeliveryAttempt', { parentId: eventId, order: 'asc' });
  const ctx = useSosContext();
  const sms = useQuery({ queryKey: ['local', 'smsCap'], queryFn: smsCapability });
  const [confirm, setConfirm] = useState(false);
  const [reason, setReason] = useState('');
  if (!ev.data) return null;
  const e = ev.data.data;
  const active = e.status === 'ACTIVE' || e.status === 'ACKNOWLEDGED';
  const list = attempts.data?.map((a) => a.data) ?? [];
  const anyFailed = list.some((a) => a.status === 'FAILED' && a.channel === 'SMS_DEVICE');

  return (
    <div className="space-y-4">
      <div className={cx('rounded-2xl p-5 text-white', active ? 'bg-red-600' : 'bg-slate-700')}>
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">{active ? t('sos.activated') : t(e.status === 'CANCELLED' ? 'sos.cancelled' : 'sos.resolved')}</h1>
          <Badge className="bg-white/20 text-white">{t(`sosStatus.${e.status}`)}</Badge>
        </div>
        <p className="mt-1 text-white/90">{t('sos.triggeredAt', { time: fmtDateTime(e.triggeredAt, lang) })}</p>
        {active && <p className="mt-3 text-[15px] leading-relaxed">{t('sos.instructions')}</p>}
      </div>

      {active && <Call108 eventId={eventId} />}

      <Card>
        <div className="flex items-start gap-3">
          <MapPin className="mt-1 size-5 text-brand-700" aria-hidden />
          <div className="flex-1">
            <h2 className="font-bold">{t('sos.location')}</h2>
            {typeof e.latitude === 'number' && typeof e.longitude === 'number' ? (
              <>
                <p className="font-mono text-sm">{e.latitude.toFixed(5)}, {e.longitude.toFixed(5)}</p>
                {e.locationAccuracy != null && <p className="text-sm text-muted">{t('sos.accuracy', { m: Math.round(e.locationAccuracy) })}</p>}
                <p className="text-sm text-muted">{t('sos.capturedAt', { time: fmtTime(e.locationAt, lang) })}</p>
                <a href={osmLink(e.latitude, e.longitude)} target="_blank" rel="noreferrer" className="text-sm font-semibold text-brand-700">{t('hospitals.directions')} ↗</a>
              </>
            ) : (
              <p className="text-sm text-muted">{active ? t('sos.locationAcquiring') : t('sos.locationUnavailable')}</p>
            )}
          </div>
        </div>
      </Card>

      <Card>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-bold">{t('sos.status')}</h2>
          <SyncBadge status={ev.data.syncStatus} />
        </div>
        <p className="mb-2 text-sm text-muted">{ev.data.syncStatus === 'synced' ? t('sos.syncedServer') : `${t('sos.savedLocally')} · ${t('sos.notSynced')}`}</p>
        <ul className="divide-y divide-line">
          {list.map((a) => (
            <li key={a.id} className="flex items-center gap-2 py-2 text-sm">
              <span className="flex-1">
                <span className="font-semibold">{t(`delivery.channel.${a.channel}`)}</span>
                <span className="text-muted"> · {t(`delivery.recipient.${a.recipientType}`)}{a.recipientPhoneMasked ? ` ${a.recipientPhoneMasked}` : ''}</span>
                {a.lastError && a.status === 'FAILED' && <span className="block text-xs text-red-700">{a.lastError}</span>}
              </span>
              <Badge tone={a.status === 'DELIVERED' ? 'green' : a.status === 'FAILED' ? 'red' : a.status === 'SENT_TO_PROVIDER' ? 'brand' : 'neutral'}>{t(`delivery.status.${a.status}`)}</Badge>
            </li>
          ))}
          {list.length === 0 && <li className="py-2 text-sm text-muted">{t('delivery.status.QUEUED')}…</li>}
        </ul>
        {list.some((a) => a.channel === 'SMS_COMPOSER') && <p className="mt-2 text-xs text-muted">{t('delivery.composerNote')}</p>}
      </Card>

      {active && (
        <div className="space-y-3">
          {!sms.data?.direct && <Banner tone="warn">{t('sos.directSmsOff')}</Banner>}
          {isNative() && sms.data && !sms.data.direct && sms.data.permission !== 'denied' && (
            <Button block variant="outline" onClick={async () => { await MatruSos.requestSmsPermission(); await sms.refetch(); }}>{t('sos.enableSms')}</Button>
          )}
          <Button block size="lg" variant={sms.data?.direct ? 'outline' : 'danger'} onClick={() => void openSmsComposer(eventId)}>
            <MessageSquare className="size-5" aria-hidden /> {t('sos.smsComposer')}
          </Button>
          {anyFailed && <Button block variant="outline" onClick={() => void retryFailed(eventId)}><RefreshCw className="size-5" aria-hidden />{t('sos.retryFailed')}</Button>}
        </div>
      )}

      <RecipientsCard ctx={ctx.data} />

      {active && <Button block variant="ghost" onClick={() => setConfirm(true)}>{t('sos.cancel')}</Button>}
      {!active && <Button block variant="secondary" onClick={() => nav('/mother')}>{t('nav.home')}</Button>}

      <Modal open={confirm} onClose={() => setConfirm(false)} title={t('sos.cancelConfirmTitle')}>
        <p className="mb-3 text-muted">{t('sos.cancelConfirmBody')}</p>
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('common.notes')} maxLength={300} />
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button variant="primary" onClick={() => setConfirm(false)}>{t('sos.cancelKeep')}</Button>
          <Button variant="outline" onClick={async () => { await cancelSos(eventId, reason); setConfirm(false); }}>{t('sos.cancelYes')}</Button>
        </div>
      </Modal>
    </div>
  );
}
