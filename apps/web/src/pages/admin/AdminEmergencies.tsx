import { Badge, PageHeader, Spinner } from '../../components/ui';
import { useT } from '../../i18n';
import { fmtDateTime } from '../../lib/format';
import { Table, Td, useRemote } from './common';

interface E { id: string; status: string; triggeredAt: string; internetAvailable: boolean; smsStatus: string; pushStatus: string; acknowledgedAt: string | null; resolvedAt: string | null; resolutionNotes: string | null; patient: { patientCode: string; name: string; village: string }; attemptCount: number }

export function AdminEmergencies() {
  const { t, lang } = useT();
  const q = useRemote<{ events: E[] }>(['sosHistory'], '/api/sos/history?limit=500');
  return (
    <div className="space-y-4">
      <PageHeader title={t('admin.sos.history')} />
      {!q.data ? <Spinner /> : (
        <Table head={[t('common.date'), t('profile.patientId'), t('common.village'), t('common.status'), t('sos.internetAtTrigger'), 'SMS', t('delivery.channel.IN_APP'), t('ashaDash.acknowledged'), t('sosStatus.RESOLVED')]}>
          {q.data.events.map((e) => (
            <tr key={e.id} className={e.status === 'ACTIVE' ? 'bg-red-50' : ''}>
              <Td>{fmtDateTime(e.triggeredAt, lang)}</Td><Td className="font-mono">{e.patient.patientCode}</Td><Td>{e.patient.village}</Td>
              <Td><Badge tone={e.status === 'ACTIVE' ? 'red' : e.status === 'ACKNOWLEDGED' ? 'yellow' : 'neutral'}>{t(`sosStatus.${e.status}`)}</Badge></Td>
              <Td>{e.internetAvailable ? t('common.yes') : t('common.no')}</Td>
              <Td>{t(`delivery.status.${e.smsStatus}`)}</Td><Td>{t(`delivery.status.${e.pushStatus}`)}</Td>
              <Td>{fmtDateTime(e.acknowledgedAt, lang)}</Td><Td>{fmtDateTime(e.resolvedAt, lang)}{e.resolutionNotes ? ` · ${e.resolutionNotes}` : ''}</Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
