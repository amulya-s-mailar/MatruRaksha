import type { AshaWorkerDto, PatientDto } from '@matruraksha/shared';
import { useState } from 'react';
import { Input, PageHeader, RiskBadge, Select, Spinner } from '../../components/ui';
import { useT } from '../../i18n';
import { api } from '../../lib/api';
import { fmtDate } from '../../lib/format';
import { queryClient } from '../../lib/queryClient';
import { Table, Td, useRemote } from './common';

type Row = PatientDto & { eddDate: string | null; ashaCode: string | null };

export function AdminPatients() {
  const { t, lang } = useT();
  const [search, setSearch] = useState('');
  const [risk, setRisk] = useState('');
  const q = useRemote<{ patients: Row[] }>(['patients', search, risk], `/api/patients?limit=500${search ? `&search=${encodeURIComponent(search)}` : ''}${risk ? `&risk=${risk}` : ''}`);
  const ashas = useRemote<{ ashaWorkers: Array<AshaWorkerDto & { status: string }> }>(['asha'], '/api/admin/asha');
  const assign = async (patientId: string, ashaId: string) => {
    await api(`/api/admin/patients/${patientId}/assign`, { method: 'PUT', body: { ashaId: ashaId || null } });
    await queryClient.invalidateQueries({ queryKey: ['remote'] });
  };
  return (
    <div className="space-y-4">
      <PageHeader title={t('nav.patients')} />
      <div className="flex flex-wrap gap-2">
        <Input className="max-w-sm" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('patients.searchPlaceholder')} />
        <Select className="w-44" value={risk} onChange={(e) => setRisk(e.target.value)}>
          <option value="">{t('common.all')}</option><option value="RED">{t('risk.RED')}</option><option value="YELLOW">{t('risk.YELLOW')}</option><option value="GREEN">{t('risk.GREEN')}</option><option value="NONE">{t('ashaDash.unassessed')}</option>
        </Select>
      </div>
      {!q.data ? <Spinner /> : (
        <Table head={[t('profile.patientId'), t('common.name'), t('common.village'), t('profile.edd'), t('patients.latestRisk'), t('admin.assign')]}>
          {q.data.patients.map((p) => (
            <tr key={p.id}>
              <Td className="font-mono">{p.patientCode}</Td><Td className="font-semibold">{p.name}</Td><Td>{p.village}, {p.district}</Td>
              <Td>{fmtDate(p.eddDate, lang)}</Td><Td><RiskBadge level={p.latestRiskLevel} /></Td>
              <Td>
                <Select className="min-h-10 w-48 text-sm" value={p.assignedAshaId ?? ''} onChange={(e) => void assign(p.id, e.target.value)}>
                  <option value="">{t('admin.unassigned')}</option>
                  {(ashas.data?.ashaWorkers ?? []).filter((a) => a.status === 'ACTIVE').map((a) => <option key={a.id} value={a.id}>{a.ashaCode} · {a.name} ({a.village})</option>)}
                </Select>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
