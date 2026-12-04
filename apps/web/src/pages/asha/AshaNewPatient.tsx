import { eddFromLmp } from '@matruraksha/shared';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Banner, Button, Card, Checkbox, Field, Input, PageHeader } from '../../components/ui';
import { useT } from '../../i18n';
import { api, ApiError } from '../../lib/api';
import { syncNow } from '../../lib/sync/engine';

/** Field registration of a pregnant woman (needs connectivity to obtain a server patient ID). */
export function AshaNewPatient() {
  const { t, tv } = useT();
  const nav = useNavigate();
  const [f, setF] = useState({ name: '', phone: '', age: '', village: '', district: '', lmpDate: '', eddDate: '', consentDataProcessing: false, consentSms: true });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setErr(null);
    setErrors({});
    try {
      const res = await api<{ patient: { id: string } }>('/api/patients', {
        method: 'POST',
        body: { ...f, age: f.age ? Number(f.age) : null, lmpDate: f.lmpDate || null, eddDate: f.eddDate || null, consentDataProcessing: f.consentDataProcessing || undefined },
      });
      await syncNow();
      nav(`/asha/patients/${res.patient.id}`, { replace: true });
    } catch (e) {
      if (e instanceof ApiError && Array.isArray(e.details)) setErrors(Object.fromEntries((e.details as Array<{ path: string; message: string }>).map((d) => [d.path, tv(d.message)])));
      setErr(e instanceof ApiError && e.isNetwork ? t('common.onlineOnly') : t('common.error'));
    } finally {
      setBusy(false);
    }
  };
  const inp = (k: keyof typeof f, label: string, type = 'text') => (
    <Field label={label} error={errors[k]}><Input type={type} value={String(f[k])} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>
  );
  return (
    <div className="space-y-4">
      <PageHeader title={t('auth.register')} back="/asha" />
      <Card className="space-y-3">
        {inp('name', t('common.name'))}
        {inp('phone', t('auth.phone'), 'tel')}
        {inp('age', t('auth.age'))}
        <div className="grid grid-cols-2 gap-3">{inp('village', t('common.village'))}{inp('district', t('common.district'))}</div>
        <Field label={t('auth.lmpDate')} hint={f.lmpDate ? t('profile.eddCalculated', { date: eddFromLmp(f.lmpDate) }) : undefined}><Input type="date" value={f.lmpDate} onChange={(e) => setF({ ...f, lmpDate: e.target.value })} /></Field>
        {inp('eddDate', t('auth.eddDate'), 'date')}
        <Checkbox label={t('auth.consentData')} checked={f.consentDataProcessing} onChange={(e) => setF({ ...f, consentDataProcessing: e.target.checked })} />
        {errors.consentDataProcessing && <p className="text-sm text-red-700">{t('validation.consent_required')}</p>}
        <Checkbox label={t('auth.consentSms')} checked={f.consentSms} onChange={(e) => setF({ ...f, consentSms: e.target.checked })} />
      </Card>
      {err && <Banner tone="warn">{err}</Banner>}
      <Button block size="lg" loading={busy} disabled={!f.consentDataProcessing} onClick={() => void save()}>{t('common.save')}</Button>
    </div>
  );
}
