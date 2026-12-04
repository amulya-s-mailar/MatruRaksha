import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Banner, Button, Card, Field, Input, KV, PageHeader, SyncBadge } from '../../components/ui';
import { useT } from '../../i18n';
import { useSession } from '../../lib/auth/session';
import { db } from '../../lib/db';
import { fmtDateTime } from '../../lib/format';
import { locationPermission, requestLocationPermission } from '../../lib/location';
import { notificationPermission, requestNotificationPermission } from '../../lib/notifications';
import { isNative } from '../../lib/platform';
import { invalidateLocal } from '../../lib/queryClient';
import { useSettings } from '../../lib/settings';
import { MatruSos } from '../../lib/sos/native';
import { listConflicts, resolveKeepMine, resolveKeepServer } from '../../lib/store/records';
import { syncNow, useSync } from '../../lib/sync/engine';
import { LanguageToggle } from '../auth/LanguageToggle';
import type { PushableEntity } from '@matruraksha/shared';

export function SettingsPage({ admin }: { admin?: boolean }) {
  const { t, lang } = useT();
  const nav = useNavigate();
  const settings = useSettings();
  const { user, logout } = useSession();
  const sync = useSync();
  const [server, setServer] = useState(settings.apiBaseUrl);
  const perms = useQuery({
    queryKey: ['local', 'perms'],
    queryFn: async () => {
      const cap = isNative() ? await MatruSos.getCapabilities().catch(() => null) : null;
      return { location: await locationPermission(), notifications: await notificationPermission(), sms: cap?.smsPermission ?? null, battery: cap?.ignoringBatteryOptimizations ?? null };
    },
  });
  const conflicts = useQuery({ queryKey: ['local', 'conflicts'], queryFn: listConflicts });
  const permLabel = (p: string | null | undefined) => (p === 'granted' ? t('settings.granted') : p === 'denied' ? t('settings.denied') : t('settings.prompt'));
  const PermRow = ({ label, value, onRequest }: { label: string; value: string | null | undefined; onRequest: () => Promise<unknown> }) => (
    <div className="flex items-center justify-between gap-3 border-b border-line py-2 last:border-0">
      <span>{label}</span>
      <span className="flex items-center gap-2">
        <span className={value === 'granted' ? 'font-semibold text-emerald-700' : 'text-muted'}>{permLabel(value)}</span>
        {value !== 'granted' && <Button size="sm" variant="secondary" onClick={async () => { await onRequest(); await perms.refetch(); }}>{t('settings.request')}</Button>}
      </span>
    </div>
  );

  return (
    <div className="space-y-4">
      <PageHeader title={t('settings.title')} />
      <Card className="flex items-center justify-between">
        <span className="font-semibold">{t('settings.language')}</span>
        <LanguageToggle />
      </Card>

      {!admin && (
        <Card>
          <h2 className="mb-2 font-bold">{t('settings.permissions')}</h2>
          <PermRow label={t('settings.location')} value={perms.data?.location} onRequest={requestLocationPermission} />
          <PermRow label={t('settings.notifications')} value={perms.data?.notifications} onRequest={requestNotificationPermission} />
          {isNative() ? (
            <>
              <PermRow label={t('settings.sms')} value={perms.data?.sms} onRequest={() => MatruSos.requestSmsPermission()} />
              <div className="border-t border-line pt-3">
                <p className="font-semibold">{t('settings.battery')}</p>
                <p className="text-sm text-muted">{t('settings.batteryHint')}</p>
                {perms.data?.battery ? <p className="mt-1 text-sm font-semibold text-emerald-700">{t('settings.batteryOk')}</p> : <Button className="mt-2" size="sm" variant="secondary" onClick={() => void MatruSos.openBatteryOptimizationSettings()}>{t('settings.batteryOpen')}</Button>}
              </div>
              <label className="mt-3 flex items-center gap-3">
                <input type="checkbox" className="size-5 accent-brand-700" checked={settings.deviceSmsParallel} onChange={(e) => void settings.update({ deviceSmsParallel: e.target.checked })} />
                <span className="text-sm">{t('settings.deviceSmsParallel')}</span>
              </label>
            </>
          ) : (
            <p className="mt-2 text-sm text-muted">{t('settings.webPlatform')}</p>
          )}
        </Card>
      )}

      {!admin && (
        <Card>
          <h2 className="mb-2 font-bold">{t('settings.sync')}</h2>
          <p className="text-sm text-muted">{sync.lastSyncAt ? t('settings.lastSync', { time: fmtDateTime(sync.lastSyncAt, lang) }) : t('settings.neverSynced')}</p>
          <p className="text-sm text-muted">{t('settings.pending', { n: sync.pending })}</p>
          {sync.lastError && <p className="text-sm text-red-700">{t('sync.error')}: {sync.lastError}</p>}
          <Button className="mt-2" size="sm" loading={sync.phase === 'syncing'} onClick={() => void syncNow({ force: true })}>{t('settings.syncNow')}</Button>
          {(conflicts.data ?? []).length > 0 && (
            <div className="mt-4 space-y-3">
              <p className="font-semibold">{t('sync.conflictTitle')}</p>
              <p className="text-sm text-muted">{t('sync.conflictBody')}</p>
              {conflicts.data!.map((c) => (
                <div key={`${c.entity}:${c.id}`} className="rounded-xl border border-line p-3">
                  <div className="flex items-center justify-between text-sm"><span className="font-mono">{c.entity}</span><SyncBadge status={c.syncStatus} /></div>
                  {c.syncError && <p className="text-xs text-red-700">{c.syncError}</p>}
                  {c.syncStatus === 'conflict' && (
                    <>
                      <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                        <pre className="overflow-auto rounded bg-canvas p-2">{t('sync.mine')}{'\n'}{JSON.stringify(c.data, null, 1).slice(0, 400)}</pre>
                        <pre className="overflow-auto rounded bg-canvas p-2">{t('sync.server')}{'\n'}{JSON.stringify(c.conflictData, null, 1).slice(0, 400)}</pre>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <Button size="sm" variant="secondary" onClick={async () => { await resolveKeepMine(c.entity as PushableEntity, c.id); await invalidateLocal(); void syncNow({ force: true }); }}>{t('sync.keepMine')}</Button>
                        <Button size="sm" variant="outline" onClick={async () => { await resolveKeepServer(c.entity, c.id); await invalidateLocal(); await sync.refreshCounts(); }}>{t('sync.keepServer')}</Button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      <Card className="space-y-3">
        <Field label={t('settings.server')} hint={t('settings.serverHint')}>
          <Input value={server} onChange={(e) => setServer(e.target.value)} inputMode="url" autoCapitalize="off" />
        </Field>
        <Button size="sm" variant="secondary" onClick={() => void settings.update({ apiBaseUrl: server.trim() })}>{t('common.save')}</Button>
      </Card>

      <Card>
        <h2 className="mb-2 font-bold">{t('settings.about')}</h2>
        <KV k={t('common.name')} v={user?.name ?? '—'} />
        <KV k={t('settings.version', { v: '' }).trim()} v="1.0.0" />
        <KV k="Local DB" v={`${db().kind}${db().encrypted ? ' (encrypted)' : ''}`} />
        {!db().encrypted && isNative() && <Banner tone="warn">Local database encryption unavailable on this device.</Banner>}
      </Card>

      <Button block variant="outline" onClick={async () => { await logout(); nav('/login', { replace: true }); }}>{t('auth.logout')}</Button>
    </div>
  );
}
