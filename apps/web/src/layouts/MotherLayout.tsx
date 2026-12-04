import { Bell, HeartPulse, Home, Menu, Siren } from 'lucide-react';
import { NavLink, Outlet, Link, useLocation } from 'react-router';
import { Banner } from '../components/ui';
import { StatusBar } from '../components/StatusBar';
import { useLocalList, useMyPatientId } from '../hooks/useLocal';
import { useT } from '../i18n';
import type { LocalEvent } from '../lib/sos/service';

export function MotherLayout() {
  const { t } = useT();
  const patientId = useMyPatientId();
  const loc = useLocation();
  const events = useLocalList<LocalEvent>('emergencyEvent', { patientId: patientId ?? '__none__', limit: 5 });
  const active = events.data?.find((e) => e.data.status === 'ACTIVE' || e.data.status === 'ACKNOWLEDGED');
  const item = 'flex flex-1 flex-col items-center gap-0.5 py-2 text-xs font-semibold';
  return (
    <div className="mx-auto flex min-h-full max-w-xl flex-col">
      <StatusBar />
      {active && !loc.pathname.startsWith('/mother/sos') && (
        <div className="px-4 pt-2">
          <Banner tone="danger" action={<Link to={`/mother/sos/${active.id}`} className="rounded-lg bg-white px-3 py-1.5 text-sm font-bold text-red-700">{t('sos.viewActive')}</Link>}>
            {t('sos.activeBanner')}
          </Banner>
        </div>
      )}
      <main className="flex-1 px-4 pb-28 pt-4">
        <Outlet />
      </main>
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 backdrop-blur" aria-label="Main">
        <div className="mx-auto flex max-w-xl items-end px-2">
          <NavLink to="/mother" end className={({ isActive }) => `${item} ${isActive ? 'text-brand-700' : 'text-muted'}`}>
            <Home className="size-6" aria-hidden />
            {t('nav.home')}
          </NavLink>
          <NavLink to="/mother/checkin" className={({ isActive }) => `${item} ${isActive ? 'text-brand-700' : 'text-muted'}`}>
            <HeartPulse className="size-6" aria-hidden />
            {t('nav.checkin')}
          </NavLink>
          <NavLink to="/mother/sos" className="-mt-6 flex flex-1 flex-col items-center gap-0.5 pb-2 text-xs font-bold text-red-700">
            <span className="flex size-16 items-center justify-center rounded-full bg-red-600 text-white shadow-lg ring-4 ring-white">
              <Siren className="size-8" aria-hidden />
            </span>
            {t('nav.sos')}
          </NavLink>
          <NavLink to="/mother/reminders" className={({ isActive }) => `${item} ${isActive ? 'text-brand-700' : 'text-muted'}`}>
            <Bell className="size-6" aria-hidden />
            {t('nav.reminders')}
          </NavLink>
          <NavLink to="/mother/more" className={({ isActive }) => `${item} ${isActive ? 'text-brand-700' : 'text-muted'}`}>
            <Menu className="size-6" aria-hidden />
            {t('nav.more')}
          </NavLink>
        </div>
      </nav>
    </div>
  );
}
