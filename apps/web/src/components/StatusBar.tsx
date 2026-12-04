import { CloudOff, RefreshCw } from 'lucide-react';
import { Link } from 'react-router';
import { useT } from '../i18n';
import { useSession } from '../lib/auth/session';
import { useNetwork } from '../lib/network';
import { syncNow, useSync } from '../lib/sync/engine';

/** Always-visible connectivity / sync state so users know whether data is only on the phone. */
export function StatusBar() {
  const { t } = useT();
  const online = useNetwork((s) => s.online);
  const { phase, pending, conflicts } = useSync();
  const needsReauth = useSession((s) => s.needsReauth || s.offlineOnly);
  return (
    <div className="space-y-1 px-4 pt-2">
      {!online && (
        <div className="flex items-center gap-2 rounded-lg bg-slate-800 px-3 py-2 text-sm text-white" role="status">
          <CloudOff className="size-4 shrink-0" aria-hidden /> {t('app.offline')}
        </div>
      )}
      {online && needsReauth && (
        <Link to="/login?reauth=1" className="block rounded-lg bg-amber-100 px-3 py-2 text-sm font-medium text-amber-900">
          {t('auth.sessionExpired')}
        </Link>
      )}
      {(pending > 0 || conflicts > 0 || phase === 'syncing') && (
        <button onClick={() => void syncNow({ force: true })} className="flex w-full items-center gap-2 rounded-lg bg-white px-3 py-1.5 text-left text-xs text-muted ring-1 ring-line">
          <RefreshCw className={`size-3.5 ${phase === 'syncing' ? 'animate-spin' : ''}`} aria-hidden />
          <span className="flex-1">{phase === 'syncing' ? t('sync.syncing') : t('settings.pending', { n: pending })}</span>
          {conflicts > 0 && <span className="font-semibold text-red-700">{t('settings.conflicts', { n: conflicts })}</span>}
        </button>
      )}
    </div>
  );
}
