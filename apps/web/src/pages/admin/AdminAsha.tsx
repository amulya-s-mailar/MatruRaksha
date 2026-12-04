import { createAshaSchema, type AshaWorkerDto } from '@matruraksha/shared';
import { useState } from 'react';
import { Badge, Banner, Button, Field, Input, Modal, PageHeader, Spinner } from '../../components/ui';
import { useT } from '../../i18n';
import { api, ApiError } from '../../lib/api';
import { queryClient } from '../../lib/queryClient';
import { Table, Td, useRemote } from './common';

type Row = AshaWorkerDto & { status: string; patientCount: number };
const empty = { name: '', phone: '', password: '', ashaCode: '', village: '', district: '', subCentre: '', phc: '' };

export function AdminAsha() {
  const { t, tv } = useT();
  const q = useRemote<{ ashaWorkers: Row[] }>(['asha'], '/api/admin/asha');
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['remote'] });
  const setStatus = async (userId: string, status: 'ACTIVE' | 'DISABLED') => { await api(`/api/admin/users/${userId}/status`, { method: 'PUT', body: { status } }); await refresh(); };
  const create = async () => {
    const r = createAshaSchema.safeParse(f);
    if (!r.success) { setErrors(Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), tv(i.message)]))); return; }
    try {
      await api('/api/admin/asha', { method: 'POST', body: r.data });
      setOpen(false); setF(empty); await refresh();
    } catch (e) { setErr(e instanceof ApiError ? e.code : t('common.error')); }
  };
  return (
    <div className="space-y-4">
      <PageHeader title={t('nav.ashaWorkers')} action={<Button onClick={() => { setErrors({}); setErr(null); setOpen(true); }}>+ {t('admin.createAsha')}</Button>} />
      {!q.data ? <Spinner /> : (
        <Table head={[t('asha.code'), t('common.name'), t('common.phone'), t('common.village'), t('nav.patients'), t('common.status'), t('common.actions')]}>
          {q.data.ashaWorkers.map((a) => (
            <tr key={a.id}>
              <Td className="font-mono">{a.ashaCode}</Td><Td className="font-semibold">{a.name}</Td><Td>{a.phone}</Td><Td>{a.village}, {a.district}</Td><Td>{a.patientCount}</Td>
              <Td><Badge tone={a.status === 'ACTIVE' ? 'green' : a.status === 'PENDING' ? 'yellow' : 'neutral'}>{a.status}</Badge></Td>
              <Td>
                {a.status === 'PENDING' && <Button size="sm" onClick={() => void setStatus(a.userId, 'ACTIVE')}>{t('admin.approve')}</Button>}
                {a.status === 'ACTIVE' && <Button size="sm" variant="outline" onClick={() => void setStatus(a.userId, 'DISABLED')}>{t('admin.disable')}</Button>}
                {a.status === 'DISABLED' && <Button size="sm" variant="secondary" onClick={() => void setStatus(a.userId, 'ACTIVE')}>{t('admin.enable')}</Button>}
              </Td>
            </tr>
          ))}
        </Table>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title={t('admin.createAsha')}>
        <div className="space-y-3">
          {(['name', 'phone', 'password', 'ashaCode', 'village', 'district', 'subCentre', 'phc'] as const).map((k) => (
            <Field key={k} label={{ name: t('common.name'), phone: t('common.phone'), password: t('auth.password'), ashaCode: t('asha.code'), village: t('common.village'), district: t('common.district'), subCentre: 'Sub-centre', phc: 'PHC' }[k]} error={errors[k]}>
              <Input type={k === 'password' ? 'password' : 'text'} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
            </Field>
          ))}
          {err && <Banner tone="warn">{err}</Banner>}
          <Button block onClick={() => void create()}>{t('common.save')}</Button>
        </div>
      </Modal>
    </div>
  );
}
