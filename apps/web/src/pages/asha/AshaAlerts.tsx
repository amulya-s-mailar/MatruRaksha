import { osmLink } from '@matruraksha/shared';
import { useQuery } from '@tanstack/react-query';
import { MapPin, Phone } from 'lucide-react';
import { useState } from 'react';
import { Badge, Banner, Button, Card, Empty, Modal, PageHeader, Textarea } from '../../components/ui';
import { useT } from '../../i18n';
import { api } from '../../lib/api';
import { fmtDateTime } from '../../lib/format';
import { queryClient } from '../../lib/queryClient';
import { dial } from '../../lib/sos/service';
import { useActiveSos } from '../../layouts/AshaLayout';
import { useNetwork } from '../../lib/network';

interface HistoryEvent { id: string; status: string; triggeredAt: string; resolutionNotes: string | null; patient: { name: string; patientCode: string; village: string } }

export function AshaAlerts() {
  const { t, lang } = useT();
  const online = useNetwork((s) => s.online);
  const active = useActiveSos();
  const history = useQuery({ queryKey: ['remote', 'sos', 'history'], queryFn: () => api<{ events: HistoryEvent[] }>('/api/sos/history?limit=50').then((r) => r.events), enabled: online });
  const [resolving, setResolving] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['remote', 'sos'] });
  const ack = async (id: string) => { await api(`/api/sos/${id}/acknowledge`, { method: 'POST' }); await refresh(); };
  const resolve = async () => { await api(`/api/sos/${resolving}/resolve`, { method: 'POST', body: { status: 'RESOLVED', resolutionNotes: notes } }); setResolving(null); setNotes(''); await refresh(); };

  return (
    <div className="space-y-4">
      <PageHeader title={t('nav.alerts')} />
      {!online && <Banner tone="warn">{t('common.onlineOnly')}</Banner>}
      <h2 className="text-lg font-bold text-red-700">{t('ashaDash.activeSos')}</h2>
      {(active.data ?? []).length === 0 ? <Empty>{t('ashaDash.noActiveSos')}</Empty> : active.data!.map((e) => (
        <Card key={e.id} className="space-y-2 border-2 border-red-600">
          <div className="flex items-center justify-between">
            <p className="text-lg font-bold">{e.patient.name}</p>
            <Badge tone={e.status === 'ACTIVE' ? 'red' : 'yellow'}>{t(`sosStatus.${e.status}`)}</Badge>
          </div>
          <p className="text-sm text-muted">{e.patient.patientCode} · {e.patient.village} · {t(`sos.type.${e.emergencyType}`)}</p>
          <p className="text-sm">{t('sos.triggeredAt', { time: fmtDateTime(e.triggeredAt, lang) })} · {t('sos.internetAtTrigger')}: {e.internetAvailable ? t('common.yes') : t('common.no')}</p>
          {e.latitude != null && e.longitude != null ? (
            <a className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700" href={osmLink(e.latitude, e.longitude)} target="_blank" rel="noreferrer">
              <MapPin className="size-4" aria-hidden /> {e.latitude.toFixed(5)}, {e.longitude.toFixed(5)}{e.locationAccuracy ? ` (±${Math.round(e.locationAccuracy)} m)` : ''} · {t('ashaDash.openMap')}
            </a>
          ) : <p className="text-sm text-muted">{t('sos.locationUnavailable')}</p>}
          <div className="grid grid-cols-3 gap-2">
            <Button size="sm" variant="danger" onClick={() => void dial(e.patient.phone)}><Phone className="size-4" aria-hidden />{t('common.call')}</Button>
            {e.status === 'ACTIVE' ? <Button size="sm" onClick={() => void ack(e.id)}>{t('ashaDash.acknowledge')}</Button> : <Badge tone="green" className="justify-center">{t('ashaDash.acknowledged')}</Badge>}
            <Button size="sm" variant="outline" onClick={() => setResolving(e.id)}>{t('ashaDash.resolve')}</Button>
          </div>
        </Card>
      ))}
      <h2 className="text-lg font-bold">{t('sos.history')}</h2>
      {(history.data ?? []).filter((e) => e.status === 'RESOLVED' || e.status === 'CANCELLED').map((e) => (
        <Card key={e.id} className="flex items-center justify-between">
          <div><p className="font-semibold">{e.patient.name}</p><p className="text-sm text-muted">{fmtDateTime(e.triggeredAt, lang)}{e.resolutionNotes ? ` · ${e.resolutionNotes}` : ''}</p></div>
          <Badge>{t(`sosStatus.${e.status}`)}</Badge>
        </Card>
      ))}
      <Modal open={!!resolving} onClose={() => setResolving(null)} title={t('ashaDash.resolve')}>
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('ashaDash.resolutionNotes')} />
        <Button block className="mt-3" onClick={() => void resolve()}>{t('common.save')}</Button>
      </Modal>
    </div>
  );
}
