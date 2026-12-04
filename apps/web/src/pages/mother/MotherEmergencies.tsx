import { Link } from 'react-router';
import { Badge, Card, Empty, PageHeader, SyncBadge } from '../../components/ui';
import { useLocalList, useMyPatientId } from '../../hooks/useLocal';
import { useT } from '../../i18n';
import { fmtDateTime } from '../../lib/format';
import type { LocalEvent } from '../../lib/sos/service';

export function MotherEmergencies() {
  const { t, lang } = useT();
  const pid = useMyPatientId();
  const list = useLocalList<LocalEvent>('emergencyEvent', { patientId: pid ?? '__none__' });
  return (
    <div>
      <PageHeader title={t('sos.history')} back="/mother/more" />
      {(list.data ?? []).length === 0 ? <Empty>{t('sos.noHistory')}</Empty> : (
        <ul className="space-y-2">
          {list.data!.map(({ data: e, syncStatus }) => (
            <li key={e.id}>
              <Link to={`/mother/sos/${e.id}`}>
                <Card>
                  <div className="flex items-center justify-between"><p className="font-bold">{t(`sos.type.${e.emergencyType}`)}</p><Badge tone={e.status === 'ACTIVE' ? 'red' : 'neutral'}>{t(`sosStatus.${e.status}`)}</Badge></div>
                  <p className="text-sm text-muted">{fmtDateTime(e.triggeredAt, lang)} · {t('sos.internetAtTrigger')}: {e.internetAvailable ? t('common.yes') : t('common.no')}</p>
                  <div className="mt-1 flex justify-between text-xs"><span>SMS: {t(`delivery.status.${e.smsStatus ?? 'NONE'}`)} · {t('delivery.channel.IN_APP')}: {t(`delivery.status.${e.pushStatus ?? 'NONE'}`)}</span><SyncBadge status={syncStatus} /></div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
