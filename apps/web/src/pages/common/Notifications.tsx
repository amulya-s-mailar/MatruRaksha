import type { NotificationDto } from '@matruraksha/shared';
import { Bell } from 'lucide-react';
import { Button, Card, Empty, PageHeader, cx } from '../../components/ui';
import { useLocalList } from '../../hooks/useLocal';
import { useT } from '../../i18n';
import { useSession } from '../../lib/auth/session';
import { fmtDateTime } from '../../lib/format';
import { nowIso } from '../../lib/ids';
import { invalidateLocal } from '../../lib/queryClient';
import { saveLocal } from '../../lib/store/records';

/** Notification history (synced from the server, readable offline). Marking read is queued offline too. */
export function Notifications() {
  const { t, lang } = useT();
  const userId = useSession((s) => s.user?.id);
  const list = useLocalList<NotificationDto>('notification', { parentId: userId ?? '__none__' });
  const items = list.data ?? [];
  const markRead = async (n: NotificationDto) => {
    if (n.readAt) return;
    await saveLocal('notification', { ...n, readAt: nowIso() });
    await invalidateLocal();
  };
  return (
    <div>
      <PageHeader title={t('notifications.title')} action={items.some((n) => !n.data.readAt) ? <Button size="sm" variant="ghost" onClick={async () => { for (const n of items) await markRead(n.data); }}>{t('notifications.markAllRead')}</Button> : undefined} />
      {items.length === 0 ? <Empty>{t('notifications.empty')}</Empty> : (
        <ul className="space-y-2">
          {items.map(({ data: n }) => (
            <li key={n.id}>
              <Card className={cx('flex gap-3', !n.readAt && 'border-brand-200 bg-brand-50/50')} onClick={() => void markRead(n)}>
                <Bell className={cx('mt-1 size-5 shrink-0', n.type.startsWith('SOS') || n.type === 'RISK_RED' ? 'text-red-600' : 'text-brand-700')} aria-hidden />
                <div className="flex-1">
                  <p className="font-semibold">{n.title}</p>
                  <p className="text-[15px] text-muted">{n.body}</p>
                  <p className="mt-1 text-xs text-muted">{fmtDateTime(n.createdAt, lang)}</p>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
