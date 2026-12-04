import { eddFromLmp, type PatientDto, type PregnancyDto } from '@matruraksha/shared';
import { useEffect, useState } from 'react';
import { Banner, Button, Card, Field, Input, KV, PageHeader, Select, SyncBadge } from '../../components/ui';
import { useLocalList, useLocalRecord, useMyPatientId } from '../../hooks/useLocal';
import { useT } from '../../i18n';
import { fmtDate } from '../../lib/format';
import { uuid } from '../../lib/ids';
import { invalidateLocal } from '../../lib/queryClient';
import { saveLocal } from '../../lib/store/records';
import { syncNow } from '../../lib/sync/engine';

const BLOOD = ['UNKNOWN', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

export function MotherProfile() {
  const { t, lang } = useT();
  const pid = useMyPatientId();
  const rec = useLocalRecord<PatientDto>('patient', pid);
  const pregs = useLocalList<PregnancyDto>('pregnancy', { patientId: pid ?? '__none__' });
  const preg = pregs.data?.find((p) => p.data.status === 'ACTIVE');
  const [p, setP] = useState<Partial<PatientDto>>({});
  const [g, setG] = useState<Partial<PregnancyDto>>({});
  const [saved, setSaved] = useState(false);
  useEffect(() => { if (rec.data) setP(rec.data.data); }, [rec.data]);
  useEffect(() => { if (preg) setG(preg.data); }, [preg]);
  if (!rec.data || !pid) return null;

  const save = async () => {
    await saveLocal('patient', { ...rec.data!.data, ...p, id: pid } as PatientDto);
    const edd = g.eddDate || (g.lmpDate ? eddFromLmp(g.lmpDate) : null);
    if (edd) await saveLocal('pregnancy', { id: preg?.id ?? uuid(), patientId: pid, status: 'ACTIVE', highRiskFactors: [], ...g, eddDate: edd } as PregnancyDto);
    await invalidateLocal();
    setSaved(true);
    void syncNow();
  };

  return (
    <div className="space-y-4">
      <PageHeader title={t('profile.title')} back="/mother/more" />
      <Card>
        <KV k={t('profile.patientId')} v={<span className="font-mono">{rec.data.data.patientCode}</span>} />
        <KV k={t('common.phone')} v={rec.data.data.phone} />
        <KV k={t('profile.consent')} v={rec.data.data.consentGivenAt ? t('profile.consentGiven', { date: fmtDate(rec.data.data.consentGivenAt, lang) }) : '—'} />
        <div className="pt-2"><SyncBadge status={rec.data.syncStatus} /></div>
      </Card>
      <Card className="space-y-3">
        <h2 className="font-bold">{t('profile.personal')}</h2>
        <Field label={t('common.name')}><Input value={p.name ?? ''} onChange={(e) => setP({ ...p, name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('auth.age')}><Input inputMode="numeric" value={p.age ?? ''} onChange={(e) => setP({ ...p, age: e.target.value ? Number(e.target.value.replace(/\D/g, '')) : null })} /></Field>
          <Field label={t('profile.bloodGroup')}><Select value={p.bloodGroup ?? 'UNKNOWN'} onChange={(e) => setP({ ...p, bloodGroup: e.target.value as PatientDto['bloodGroup'] })}>{BLOOD.map((b) => <option key={b} value={b}>{b === 'UNKNOWN' ? t('common.notSure') : b}</option>)}</Select></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('common.village')}><Input value={p.village ?? ''} onChange={(e) => setP({ ...p, village: e.target.value })} /></Field>
          <Field label={t('common.district')}><Input value={p.district ?? ''} onChange={(e) => setP({ ...p, district: e.target.value })} /></Field>
        </div>
        <Field label={t('profile.address')}><Input value={p.address ?? ''} onChange={(e) => setP({ ...p, address: e.target.value })} /></Field>
        <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 size-5 accent-brand-700" checked={p.consentSms ?? false} onChange={(e) => setP({ ...p, consentSms: e.target.checked })} /><span className="text-sm">{t('auth.consentSms')}</span></label>
      </Card>
      <Card className="space-y-3">
        <h2 className="font-bold">{t('profile.pregnancy')}</h2>
        <Field label={t('profile.lmp')} hint={g.lmpDate ? t('profile.eddCalculated', { date: fmtDate(eddFromLmp(g.lmpDate), lang) }) : undefined}><Input type="date" value={g.lmpDate ?? ''} onChange={(e) => setG({ ...g, lmpDate: e.target.value || null })} /></Field>
        <Field label={t('profile.edd')}><Input type="date" value={g.eddDate ?? ''} onChange={(e) => setG({ ...g, eddDate: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('profile.gravida')}><Input inputMode="numeric" value={g.gravida ?? ''} onChange={(e) => setG({ ...g, gravida: e.target.value ? Number(e.target.value) : null })} /></Field>
          <Field label={t('profile.para')}><Input inputMode="numeric" value={g.para ?? ''} onChange={(e) => setG({ ...g, para: e.target.value ? Number(e.target.value) : null })} /></Field>
        </div>
        <Field label={t('profile.rchId')}><Input value={g.rchId ?? ''} onChange={(e) => setG({ ...g, rchId: e.target.value })} /></Field>
      </Card>
      {saved && <Banner tone="success">{t('profile.saved')}</Banner>}
      <Button block size="lg" onClick={() => void save()}>{t('common.save')}</Button>
    </div>
  );
}
