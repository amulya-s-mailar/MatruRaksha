import { HOSPITAL_TYPES, hospitalSchema, type HospitalDto } from '@matruraksha/shared';
import { useState } from 'react';
import { Badge, Banner, Button, Checkbox, Field, Input, Modal, PageHeader, Select, Spinner } from '../../components/ui';
import { useT } from '../../i18n';
import { api } from '../../lib/api';
import { queryClient } from '../../lib/queryClient';
import { Table, Td, useRemote } from './common';

type Draft = Partial<HospitalDto>;

export function AdminHospitals() {
  const { t } = useT();
  const q = useRemote<{ hospitals: HospitalDto[] }>(['hospitals'], '/api/hospitals?includeInactive=true');
  const [edit, setEdit] = useState<Draft | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    const r = hospitalSchema.safeParse({ ...edit, latitude: Number(edit?.latitude), longitude: Number(edit?.longitude) });
    if (!r.success) { setErr(r.error.issues.map((i) => i.path.join('.')).join(', ')); return; }
    await api(edit?.id ? `/api/hospitals/${edit.id}` : '/api/hospitals', { method: edit?.id ? 'PUT' : 'POST', body: r.data });
    setEdit(null);
    await queryClient.invalidateQueries({ queryKey: ['remote', 'hospitals'] });
  };
  const s = (k: keyof HospitalDto) => (edit?.[k] as string | number | undefined) ?? '';
  return (
    <div className="space-y-4">
      <PageHeader title={t('nav.hospitals')} action={<Button onClick={() => { setErr(null); setEdit({ type: 'PHC', isActive: true }); }}>+ {t('admin.hospitalAdd')}</Button>} />
      {!q.data ? <Spinner /> : (
        <Table head={[t('common.name'), t('reminders.type'), t('common.district'), t('common.phone'), '', t('common.actions')]}>
          {q.data.hospitals.map((h) => (
            <tr key={h.id}>
              <Td className="font-semibold">{h.name}</Td><Td>{t(`hospitals.type.${h.type}`)}</Td><Td>{h.district}</Td><Td>{h.phone ?? '—'}</Td>
              <Td><div className="flex flex-wrap gap-1">{h.has24x7 && <Badge tone="green">24×7</Badge>}{h.hasCEmONC && <Badge tone="green">CEmONC</Badge>}{h.hasBloodBank && <Badge tone="green">{t('hospitals.bloodBank')}</Badge>}{!h.isActive && <Badge>inactive</Badge>}</div></Td>
              <Td><Button size="sm" variant="outline" onClick={() => { setErr(null); setEdit(h); }}>{t('common.edit')}</Button></Td>
            </tr>
          ))}
        </Table>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? t('admin.hospitalEdit') : t('admin.hospitalAdd')}>
        {edit && (
          <div className="space-y-3">
            <Field label={t('common.name')}><Input value={s('name')} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label={t('reminders.type')}><Select value={s('type')} onChange={(e) => setEdit({ ...edit, type: e.target.value as HospitalDto['type'] })}>{HOSPITAL_TYPES.map((x) => <option key={x} value={x}>{t(`hospitals.type.${x}`)}</option>)}</Select></Field>
            <Field label={t('profile.address')}><Input value={s('address')} onChange={(e) => setEdit({ ...edit, address: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('common.village')}><Input value={s('village')} onChange={(e) => setEdit({ ...edit, village: e.target.value })} /></Field>
              <Field label={t('common.district')}><Input value={s('district')} onChange={(e) => setEdit({ ...edit, district: e.target.value })} /></Field>
              <Field label={t('admin.latitude')}><Input inputMode="decimal" value={s('latitude')} onChange={(e) => setEdit({ ...edit, latitude: e.target.value as unknown as number })} /></Field>
              <Field label={t('admin.longitude')}><Input inputMode="decimal" value={s('longitude')} onChange={(e) => setEdit({ ...edit, longitude: e.target.value as unknown as number })} /></Field>
            </div>
            <Field label={t('common.phone')}><Input value={s('phone')} onChange={(e) => setEdit({ ...edit, phone: e.target.value || null })} /></Field>
            <Checkbox label={t('hospitals.open24x7')} checked={!!edit.has24x7} onChange={(e) => setEdit({ ...edit, has24x7: e.target.checked })} />
            <Checkbox label={t('hospitals.cemonc')} checked={!!edit.hasCEmONC} onChange={(e) => setEdit({ ...edit, hasCEmONC: e.target.checked })} />
            <Checkbox label={t('hospitals.bloodBank')} checked={!!edit.hasBloodBank} onChange={(e) => setEdit({ ...edit, hasBloodBank: e.target.checked })} />
            <Checkbox label="Active" checked={edit.isActive !== false} onChange={(e) => setEdit({ ...edit, isActive: e.target.checked })} />
            {err && <Banner tone="warn">{t('validation.invalid')}: {err}</Banner>}
            <Button block onClick={() => void save()}>{t('common.save')}</Button>
          </div>
        )}
      </Modal>
    </div>
  );
}
