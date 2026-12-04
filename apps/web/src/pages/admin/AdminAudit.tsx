import { PageHeader, Spinner } from '../../components/ui';
import { useT } from '../../i18n';
import { fmtDateTime } from '../../lib/format';
import { Table, Td, useRemote } from './common';

interface L { id: string; action: string; entity: string | null; entityId: string | null; actorRole: string | null; actorName: string | null; createdAt: string; metadata: Record<string, unknown> }

export function AdminAudit() {
  const { t, lang } = useT();
  const q = useRemote<{ logs: L[] }>(['audit'], '/api/admin/audit-logs?limit=500');
  return (
    <div className="space-y-4">
      <PageHeader title={t('nav.auditLogs')} />
      {!q.data ? <Spinner /> : (
        <Table head={[t('admin.audit.time'), t('admin.audit.actor'), t('admin.audit.action'), t('admin.audit.entity'), t('common.details')]}>
          {q.data.logs.map((l) => (
            <tr key={l.id}>
              <Td>{fmtDateTime(l.createdAt, lang)}</Td><Td>{l.actorName ?? '—'} <span className="text-muted">{l.actorRole}</span></Td>
              <Td className="font-mono text-xs">{l.action}</Td><Td className="font-mono text-xs">{l.entity}{l.entityId ? ` ${l.entityId.slice(0, 8)}` : ''}</Td>
              <Td className="font-mono text-xs">{Object.keys(l.metadata).length ? JSON.stringify(l.metadata) : ''}</Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
