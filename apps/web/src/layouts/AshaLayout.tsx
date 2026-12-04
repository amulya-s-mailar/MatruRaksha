import type { EmergencyEventDto } from '@matruraksha/shared';
import { useQuery } from '@tanstack/react-query';
import { Bell, LayoutDashboard, Settings, Siren, Users } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { Banner } from '../components/ui';
import { StatusBar } from '../components/StatusBar';
import { useT } from '../i18n';
import { api } from '../lib/api';
import { useSession } from '../lib/auth/session';
import { useNetwork } from '../lib/network';
import { notifyNow } from '../lib/notifications';

type ActiveSos = EmergencyEventDto & { patient: { id: string; name: string; patientCode: string; phone: string; village: string } };

/** Polls active SOS while the app is open. (Background delivery relies on SMS to the ASHA phone and on FCM when configured.) */
export function useActiveSos() {
  const online = useNetwork((s) => s.online);
  const token = useSession((s) => s.token);
  return useQuery({
    queryKey: ['remote', 'sos', 'active'],
    queryFn: () => api<{ events: ActiveSos[] }>('/api/sos/active').then((r) => r.events),
    enabled: online && !!token,
    refetchInterval: 20_000,
    refetchIntervalInBackground: true,
  });
}

export function AshaLayout() {
  const { t } = useT();
  const sos = useActiveSos();
  const seen = useRef<Set<string>>(new Set());
  useEffect(() => {
    for (const e of sos.data ?? []) {
      if (e.status === 'ACTIVE' && !seen.current.has(e.id)) {
        seen.current.add(e.id);
        void notifyNow(t('notify.sosTitle', { name: e.patient.name }), t('notify.sosBody', { code: e.patient.patientCode, village: e.patient.village }), { channelId: 'sos_alerts', id: e.id });
      }
    }
  }, [sos.data, t]);
  const activeCount = (sos.data ?? []).filter((e) => e.status === 'ACTIVE').length;
  const item = ({ isActive }: { isActive: boolean }) => `flex flex-1 flex-col items-center gap-0.5 py-2 text-xs font-semibold ${isActive ? 'text-brand-700' : 'text-muted'}`;
  return (
    <div className="mx-auto flex min-h-full max-w-3xl flex-col">
      <StatusBar />
      {activeCount > 0 && (
        <div className="px-4 pt-2">
          <Banner tone="danger" action={<Link to="/asha/alerts" className="rounded-lg bg-white px-3 py-1.5 text-sm font-bold text-red-700">{t('sos.viewActive')}</Link>}>
            <strong>{activeCount}×</strong> {t('ashaDash.activeSos')}
          </Banner>
        </div>
      )}
      <main className="flex-1 px-4 pb-24 pt-4">
        <Outlet />
      </main>
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 backdrop-blur" aria-label="Main">
        <div className="mx-auto flex max-w-3xl px-2">
          <NavLink to="/asha" end className={item}><LayoutDashboard className="size-6" aria-hidden />{t('nav.dashboard')}</NavLink>
          <NavLink to="/asha/patients" className={item}><Users className="size-6" aria-hidden />{t('nav.patients')}</NavLink>
          <NavLink to="/asha/alerts" className={item}>
            <span className="relative">
              <Siren className="size-6" aria-hidden />
              {activeCount > 0 && <span className="absolute -right-2 -top-1 rounded-full bg-red-600 px-1.5 text-[11px] text-white">{activeCount}</span>}
            </span>
            {t('nav.alerts')}
          </NavLink>
          <NavLink to="/asha/notifications" className={item}><Bell className="size-6" aria-hidden />{t('nav.notifications')}</NavLink>
          <NavLink to="/asha/settings" className={item}><Settings className="size-6" aria-hidden />{t('nav.settings')}</NavLink>
        </div>
      </nav>
    </div>
  );
}
