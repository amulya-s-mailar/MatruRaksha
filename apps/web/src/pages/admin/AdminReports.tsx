import { Download } from 'lucide-react';
import { useState } from 'react';
import { Banner, Button, Card, PageHeader } from '../../components/ui';
import { useT } from '../../i18n';
import { api } from '../../lib/api';

export function AdminReports() {
  const { t } = useT();
  const [err, setErr] = useState<string | null>(null);
  const download = async (type: 'patients' | 'sos' | 'risk') => {
    setErr(null);
    try {
      const res = await api<Response>(`/api/admin/reports/${type}`, { raw: true });
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `matruraksha-${type}-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch {
      setErr(t('common.error'));
    }
  };
  return (
    <div className="space-y-4">
      <PageHeader title={t('admin.reports.title')} />
      {(['patients', 'sos', 'risk'] as const).map((r) => (
        <Card key={r} className="flex items-center justify-between gap-3">
          <span className="font-semibold">{t(`admin.reports.${r}`)}</span>
          <Button variant="secondary" onClick={() => void download(r)}><Download className="size-4" aria-hidden />{t('common.export')}</Button>
        </Card>
      ))}
      {err && <Banner tone="warn">{err}</Banner>}
    </div>
  );
}
