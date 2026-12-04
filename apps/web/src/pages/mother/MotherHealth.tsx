import { PageHeader } from '../../components/ui';
import { PatientTimeline } from '../../components/PatientTimeline';
import { useMyPatientId } from '../../hooks/useLocal';
import { useT } from '../../i18n';

export function MotherHealth() {
  const { t } = useT();
  const pid = useMyPatientId();
  return (
    <div>
      <PageHeader title={t('timeline.title')} back="/mother/more" />
      {pid && <PatientTimeline patientId={pid} linkBase="/mother" />}
    </div>
  );
}
