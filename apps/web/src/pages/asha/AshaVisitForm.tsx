import { ASHA_VISIT_TYPES, IFA_ADHERENCE, type AshaVisitType, type IfaAdherence, type PatientDto } from '@matruraksha/shared';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Button, Card, Checkbox, Field, Input, PageHeader, Select, Textarea } from '../../components/ui';
import { useLocalRecord } from '../../hooks/useLocal';
import { useT } from '../../i18n';
import { firstDue } from '../../lib/reminders';
import { uuid } from '../../lib/ids';
import { invalidateLocal } from '../../lib/queryClient';
import { saveLocal } from '../../lib/store/records';
import { syncNow } from '../../lib/sync/engine';

/** Digital visit record — saved offline; scheduling a follow-up also creates a reminder for the mother. */
export function AshaVisitForm() {
  const { t } = useT();
  const nav = useNavigate();
  const { id = '' } = useParams();
  const patient = useLocalRecord<PatientDto>('patient', id);
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const [f, setF] = useState({ visitDate: local, visitType: 'HOME' as AshaVisitType, observations: '', bpSystolic: '', bpDiastolic: '', weightKg: '', hbGdl: '', ifaTabletsGiven: '', ifaAdherence: 'UNKNOWN' as IfaAdherence, nextVisitDate: '' });
  const [alsoCheckin, setAlsoCheckin] = useState(false);
  const [saving, setSaving] = useState(false);
  const n = (s: string) => (s.trim() ? Number(s) : null);
  const save = async () => {
    setSaving(true);
    await saveLocal('ashaVisit', {
      id: uuid(), patientId: id, visitDate: new Date(f.visitDate).toISOString(), visitType: f.visitType, observations: f.observations.trim() || null,
      bpSystolic: n(f.bpSystolic), bpDiastolic: n(f.bpDiastolic), weightKg: n(f.weightKg), hbGdl: n(f.hbGdl), ifaTabletsGiven: n(f.ifaTabletsGiven),
      ifaAdherence: f.ifaAdherence, nextVisitDate: f.nextVisitDate || null, riskLevel: patient.data?.data.latestRiskLevel ?? null,
    });
    if (f.nextVisitDate) {
      await saveLocal('reminder', { id: uuid(), patientId: id, type: 'ASHA_VISIT', title: t('reminders.type.ASHA_VISIT'), notes: null, scheduleType: 'ONCE', timeOfDay: '10:00', startDate: f.nextVisitDate, endDate: null, nextDueAt: firstDue(f.nextVisitDate, '10:00'), status: 'ACTIVE', snoozedUntil: null, lastCompletedAt: null });
    }
    await invalidateLocal();
    void syncNow();
    nav(alsoCheckin ? `/asha/patients/${id}/checkin` : `/asha/patients/${id}`, { replace: true });
  };
  return (
    <div className="space-y-4">
      <PageHeader title={t('visit.title')} back={`/asha/patients/${id}`} />
      <p className="font-semibold">{patient.data?.data.name}</p>
      <Card className="space-y-3">
        <Field label={t('visit.date')}><Input type="datetime-local" value={f.visitDate} onChange={(e) => setF({ ...f, visitDate: e.target.value })} /></Field>
        <Field label={t('visit.type')}><Select value={f.visitType} onChange={(e) => setF({ ...f, visitType: e.target.value as AshaVisitType })}>{ASHA_VISIT_TYPES.map((x) => <option key={x} value={x}>{t(`visit.type.${x}`)}</option>)}</Select></Field>
        <Field label={t('visit.observations')}><Textarea value={f.observations} onChange={(e) => setF({ ...f, observations: e.target.value })} maxLength={2000} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('checkin.bpSys')}><Input inputMode="numeric" value={f.bpSystolic} onChange={(e) => setF({ ...f, bpSystolic: e.target.value.replace(/\D/g, '') })} /></Field>
          <Field label={t('checkin.bpDia')}><Input inputMode="numeric" value={f.bpDiastolic} onChange={(e) => setF({ ...f, bpDiastolic: e.target.value.replace(/\D/g, '') })} /></Field>
          <Field label={t('checkin.weight')}><Input inputMode="decimal" value={f.weightKg} onChange={(e) => setF({ ...f, weightKg: e.target.value })} /></Field>
          <Field label={t('checkin.hb')}><Input inputMode="decimal" value={f.hbGdl} onChange={(e) => setF({ ...f, hbGdl: e.target.value })} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('visit.ifaGiven')}><Input inputMode="numeric" value={f.ifaTabletsGiven} onChange={(e) => setF({ ...f, ifaTabletsGiven: e.target.value.replace(/\D/g, '') })} /></Field>
          <Field label={t('visit.ifaAdherence')}><Select value={f.ifaAdherence} onChange={(e) => setF({ ...f, ifaAdherence: e.target.value as IfaAdherence })}>{IFA_ADHERENCE.map((x) => <option key={x} value={x}>{t(`visit.ifa.${x}`)}</option>)}</Select></Field>
        </div>
        <Field label={`${t('visit.nextVisit')} (${t('patients.scheduleFollowUp')})`}><Input type="date" value={f.nextVisitDate} onChange={(e) => setF({ ...f, nextVisitDate: e.target.value })} /></Field>
        <Checkbox label={t('visit.alsoCheckin')} checked={alsoCheckin} onChange={(e) => setAlsoCheckin(e.target.checked)} />
      </Card>
      <Button block size="lg" loading={saving} onClick={() => void save()}>{t('common.save')}</Button>
    </div>
  );
}
