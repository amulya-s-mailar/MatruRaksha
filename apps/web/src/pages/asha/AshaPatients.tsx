import type { PatientDto, PregnancyDto, RiskLevel } from '@matruraksha/shared';
import { gestationalAge } from '@matruraksha/shared';
import { ChevronRight, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Card, Empty, Input, PageHeader, RiskBadge, SyncBadge, Tabs } from '../../components/ui';
import { useLocalList } from '../../hooks/useLocal';
import { useT } from '../../i18n';

export function AshaPatients() {
  const { t } = useT();
  const [q, setQ] = useState('');
  const [risk, setRisk] = useState<'ALL' | RiskLevel | 'NONE'>('ALL');
  const patients = useLocalList<PatientDto>('patient', { order: 'asc' });
  const pregs = useLocalList<PregnancyDto>('pregnancy', {});
  const pregBy = useMemo(() => new Map((pregs.data ?? []).filter((p) => p.data.status === 'ACTIVE').map((p) => [p.data.patientId, p.data])), [pregs.data]);
  const order: Record<string, number> = { RED: 0, YELLOW: 1, GREEN: 2 };
  const filtered = (patients.data ?? [])
    .filter(({ data: p }) => {
      const s = q.trim().toLowerCase();
      if (s && !`${p.name} ${p.patientCode} ${p.village}`.toLowerCase().includes(s)) return false;
      if (risk === 'ALL') return true;
      return risk === 'NONE' ? !p.latestRiskLevel : p.latestRiskLevel === risk;
    })
    .sort((a, b) => (order[a.data.latestRiskLevel ?? ''] ?? 3) - (order[b.data.latestRiskLevel ?? ''] ?? 3) || a.data.name.localeCompare(b.data.name));

  return (
    <div>
      <PageHeader title={t('patients.title')} />
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-3.5 size-5 text-muted" aria-hidden />
        <Input className="pl-10" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('patients.searchPlaceholder')} aria-label={t('common.search')} />
      </div>
      <Tabs value={risk} onChange={setRisk} tabs={[{ id: 'ALL', label: t('common.all') }, { id: 'RED', label: t('risk.RED') }, { id: 'YELLOW', label: t('risk.YELLOW') }, { id: 'GREEN', label: t('risk.GREEN') }, { id: 'NONE', label: t('ashaDash.unassessed') }]} />
      {filtered.length === 0 ? <Empty>{t('patients.empty')}</Empty> : (
        <ul className="space-y-2">
          {filtered.map(({ data: p, syncStatus }) => {
            const g = pregBy.get(p.id);
            const ga = g ? gestationalAge({ edd: g.eddDate, lmp: g.lmpDate }) : null;
            return (
              <li key={p.id}>
                <Link to={`/asha/patients/${p.id}`}>
                  <Card className={`flex items-center gap-3 ${p.latestRiskLevel === 'RED' ? 'border-l-4 border-l-red-600' : ''}`}>
                    <div className="flex-1">
                      <p className="font-bold">{p.name}</p>
                      <p className="text-sm text-muted">{p.patientCode} · {p.village}{ga ? ` · ${t('common.week', { n: ga.weeks })}` : ''}</p>
                      <SyncBadge status={syncStatus} />
                    </div>
                    <RiskBadge level={p.latestRiskLevel} />
                    <ChevronRight className="size-5 text-muted" aria-hidden />
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
