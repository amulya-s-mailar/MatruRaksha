import { useState } from 'react';
import { Badge, Button, PageHeader, Select, Spinner } from '../../components/ui';
import { useT } from '../../i18n';
import { api } from '../../lib/api';
import { useSession } from '../../lib/auth/session';
import { fmtDate } from '../../lib/format';
import { queryClient } from '../../lib/queryClient';
import { Table, Td, useRemote } from './common';

interface U { id: string; name: string; phone: string; role: string; status: string; createdAt: string; ashaWorker: { ashaCode: string } | null; patient: { patientCode: string } | null }

export function AdminUsers() {
  const { t, lang } = useT();
  const me = useSession((s) => s.user?.id);
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const q = useRemote<{ users: U[] }>(['users', role, status], `/api/admin/users?${role ? `role=${role}&` : ''}${status ? `status=${status}` : ''}`);
  const change = async (id: string, s: 'ACTIVE' | 'DISABLED') => { await api(`/api/admin/users/${id}/status`, { method: 'PUT', body: { status: s } }); await queryClient.invalidateQueries({ queryKey: ['remote'] }); };
  return (
    <div className="space-y-4">
      <PageHeader title={t('nav.users')} />
      <div className="flex gap-2">
        <Select className="w-40" value={role} onChange={(e) => setRole(e.target.value)}><option value="">{t('admin.role')}: {t('common.all')}</option><option>MOTHER</option><option>ASHA</option><option>ADMIN</option></Select>
        <Select className="w-44" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">{t('common.status')}: {t('common.all')}</option><option>ACTIVE</option><option>PENDING</option><option>DISABLED</option></Select>
      </div>
      {!q.data ? <Spinner /> : (
        <Table head={[t('common.name'), t('common.phone'), t('admin.role'), 'ID', t('common.status'), t('common.date'), t('common.actions')]}>
          {q.data.users.map((u) => (
            <tr key={u.id}>
              <Td className="font-semibold">{u.name}</Td><Td className="font-mono">{u.phone}</Td><Td>{u.role}</Td><Td className="font-mono">{u.ashaWorker?.ashaCode ?? u.patient?.patientCode ?? '—'}</Td>
              <Td><Badge tone={u.status === 'ACTIVE' ? 'green' : u.status === 'PENDING' ? 'yellow' : 'neutral'}>{u.status}</Badge></Td><Td>{fmtDate(u.createdAt, lang)}</Td>
              <Td>{u.id !== me && (u.status === 'ACTIVE' ? <Button size="sm" variant="outline" onClick={() => void change(u.id, 'DISABLED')}>{t('admin.disable')}</Button> : <Button size="sm" onClick={() => void change(u.id, 'ACTIVE')}>{u.status === 'PENDING' ? t('admin.approve') : t('admin.enable')}</Button>)}</Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
