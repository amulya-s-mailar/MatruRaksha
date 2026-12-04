import { NavLink, Outlet } from 'react-router';
import { useT } from '../i18n';
import { useNetwork } from '../lib/network';
import { Banner } from '../components/ui';

const links = [
  ['/admin', 'nav.dashboard'],
  ['/admin/patients', 'nav.patients'],
  ['/admin/asha', 'nav.ashaWorkers'],
  ['/admin/users', 'nav.users'],
  ['/admin/hospitals', 'nav.hospitals'],
  ['/admin/emergencies', 'admin.sos.history'],
  ['/admin/reports', 'nav.reports'],
  ['/admin/audit', 'nav.auditLogs'],
  ['/admin/settings', 'nav.settings'],
] as const;

export function AdminLayout() {
  const { t } = useT();
  const online = useNetwork((s) => s.online);
  return (
    <div className="flex min-h-full flex-col lg:flex-row">
      <aside className="border-b border-line bg-white lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:border-b-0 lg:border-r">
        <div className="px-5 py-4">
          <div className="text-lg font-bold text-brand-800">{t('app.name')}</div>
          <div className="text-sm text-muted">{t('admin.title')}</div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:overflow-visible" aria-label="Admin">
          {links.map(([to, key]) => (
            <NavLink key={to} to={to} end={to === '/admin'} className={({ isActive }) => `shrink-0 rounded-lg px-3 py-2 text-sm font-semibold ${isActive ? 'bg-brand-50 text-brand-800' : 'text-muted hover:bg-canvas'}`}>
              {t(key)}
            </NavLink>
          ))}
        </nav>
      </aside>
      <main className="mx-auto w-full max-w-6xl flex-1 p-4 lg:p-8">
        {!online && <div className="mb-4"><Banner tone="warn">{t('common.onlineOnly')}</Banner></div>}
        <Outlet />
      </main>
    </div>
  );
}
