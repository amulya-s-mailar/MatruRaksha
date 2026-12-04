import { useState } from 'react';
import { PageHeader, Select, Spinner, Stat } from '../../components/ui';
import { useT } from '../../i18n';
import { Table, Td, useRemote } from './common';

interface Stats {
  totals: Record<'patients' | 'activePregnancies' | 'ashas' | 'pendingAshas' | 'red' | 'yellow' | 'activeSos' | 'sos30' | 'unassigned', number>;
  villages: Array<{ district: string; village: string; total: number; RED: number; YELLOW: number; GREEN: number; NONE: number }>;
  districts: string[];
}

export function AdminDashboard() {
  const { t } = useT();
  const [district, setDistrict] = useState('');
  const q = useRemote<Stats>(['stats', district], `/api/admin/stats${district ? `?district=${encodeURIComponent(district)}` : ''}`);
  const s = q.data;
  return (
    <div className="space-y-6">
      <PageHeader title={t('nav.dashboard')} action={s && (
        <Select className="w-56" value={district} onChange={(e) => setDistrict(e.target.value)} aria-label={t('admin.district')}>
          <option value="">{t('common.all')}</option>
          {s.districts.map((d) => <option key={d} value={d}>{d}</option>)}
        </Select>
      )} />
      {!s ? <Spinner /> : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <Stat label={t('admin.stats.activeSos')} value={s.totals.activeSos} tone={s.totals.activeSos ? 'red' : undefined} />
            <Stat label={t('admin.stats.red')} value={s.totals.red} tone="red" />
            <Stat label={t('admin.stats.yellow')} value={s.totals.yellow} tone="yellow" />
            <Stat label={t('admin.stats.patients')} value={s.totals.patients} />
            <Stat label={t('admin.stats.activePregnancies')} value={s.totals.activePregnancies} />
            <Stat label={t('admin.stats.ashas')} value={s.totals.ashas} />
            <Stat label={t('admin.stats.pendingAshas')} value={s.totals.pendingAshas} />
            <Stat label={t('admin.stats.unassigned')} value={s.totals.unassigned} />
            <Stat label={t('admin.stats.sos30')} value={s.totals.sos30} />
          </div>
          <section>
            <h2 className="mb-2 text-lg font-bold">{t('admin.villageTable')}</h2>
            <Table head={[t('common.district'), t('common.village'), t('nav.patients'), t('risk.RED'), t('risk.YELLOW'), t('risk.GREEN'), t('ashaDash.unassessed')]}>
              {s.villages.map((v) => (
                <tr key={`${v.district}${v.village}`}>
                  <Td>{v.district}</Td><Td className="font-semibold">{v.village}</Td><Td>{v.total}</Td>
                  <Td className={v.RED ? 'font-bold text-red-700' : ''}>{v.RED}</Td><Td className={v.YELLOW ? 'font-semibold text-amber-700' : ''}>{v.YELLOW}</Td><Td>{v.GREEN}</Td><Td>{v.NONE}</Td>
                </tr>
              ))}
            </Table>
          </section>
        </>
      )}
    </div>
  );
}
