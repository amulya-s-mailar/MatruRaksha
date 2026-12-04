import type { AshaWorkerDto, PatientDto } from '@matruraksha/shared';
import { Phone } from 'lucide-react';
import { MessageThread } from '../../components/MessageThread';
import { Banner, Button, Card, KV, PageHeader } from '../../components/ui';
import { useLocalRecord, useMyPatientId } from '../../hooks/useLocal';
import { useT } from '../../i18n';
import { dial } from '../../lib/sos/service';

export function MotherAsha() {
  const { t } = useT();
  const pid = useMyPatientId();
  const patient = useLocalRecord<PatientDto>('patient', pid);
  const asha = useLocalRecord<AshaWorkerDto>('ashaWorker', patient.data?.data.assignedAshaId);
  const a = asha.data?.data;
  return (
    <div className="space-y-4">
      <PageHeader title={t('asha.title')} back="/mother/more" />
      {!a ? <Banner tone="info">{t('asha.none')}</Banner> : (
        <Card>
          <p className="text-xl font-bold">{a.name}</p>
          <KV k={t('asha.code')} v={a.ashaCode} />
          <KV k={t('common.village')} v={a.village} />
          {a.phc && <KV k="PHC" v={a.phc} />}
          <Button block className="mt-3" onClick={() => void dial(a.phone)}><Phone className="size-5" aria-hidden />{t('common.call')} · {a.phone}</Button>
        </Card>
      )}
      {pid && a && (<><h2 className="text-lg font-bold">{t('asha.messages')}</h2><MessageThread patientId={pid} /></>)}
    </div>
  );
}
