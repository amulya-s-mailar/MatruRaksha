import type { Role } from '@matruraksha/shared';
import { useEffect, useState, type ReactNode } from 'react';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router';
import { Spinner } from './components/ui';
import { AdminLayout } from './layouts/AdminLayout';
import { AshaLayout } from './layouts/AshaLayout';
import { MotherLayout } from './layouts/MotherLayout';
import { useSession } from './lib/auth/session';
import { initDb } from './lib/db';
import { startNetworkMonitor } from './lib/network';
import { setupChannels } from './lib/notifications';
import { registerPush } from './lib/push';
import { useSettings } from './lib/settings';
import { reconcileNativeSos } from './lib/sos/service';
import { startAutoSync } from './lib/sync/engine';
import { AdminAsha } from './pages/admin/AdminAsha';
import { AdminAudit } from './pages/admin/AdminAudit';
import { AdminDashboard } from './pages/admin/AdminDashboard';
import { AdminEmergencies } from './pages/admin/AdminEmergencies';
import { AdminHospitals } from './pages/admin/AdminHospitals';
import { AdminPatients } from './pages/admin/AdminPatients';
import { AdminReports } from './pages/admin/AdminReports';
import { AdminSettings } from './pages/admin/AdminSettings';
import { AdminUsers } from './pages/admin/AdminUsers';
import { AshaAlerts } from './pages/asha/AshaAlerts';
import { AshaDashboard } from './pages/asha/AshaDashboard';
import { AshaNewPatient } from './pages/asha/AshaNewPatient';
import { AshaPatientDetail } from './pages/asha/AshaPatientDetail';
import { AshaPatients } from './pages/asha/AshaPatients';
import { AshaVisitForm } from './pages/asha/AshaVisitForm';
import { Login } from './pages/auth/Login';
import { Register } from './pages/auth/Register';
import { CheckinWizard } from './pages/common/CheckinWizard';
import { CheckinResult } from './pages/common/CheckinResult';
import { Notifications } from './pages/common/Notifications';
import { SettingsPage } from './pages/common/Settings';
import { MotherAsha } from './pages/mother/MotherAsha';
import { MotherContacts } from './pages/mother/MotherContacts';
import { MotherEmergencies } from './pages/mother/MotherEmergencies';
import { MotherHealth } from './pages/mother/MotherHealth';
import { MotherHome } from './pages/mother/MotherHome';
import { MotherHospitals } from './pages/mother/MotherHospitals';
import { MotherMore } from './pages/mother/MotherMore';
import { MotherProfile } from './pages/mother/MotherProfile';
import { MotherReminders } from './pages/mother/MotherReminders';
import { SosScreen } from './pages/mother/SosScreen';

const HOME: Record<Role, string> = { MOTHER: '/mother', ASHA: '/asha', ADMIN: '/admin' };

function Guard({ role, children }: { role: Role; children: ReactNode }) {
  const { status, user } = useSession();
  if (status === 'loading') return <Spinner />;
  if (status !== 'authenticated' || !user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <Navigate to={HOME[user.role]} replace />;
  return <>{children}</>;
}

function RootRedirect() {
  const { status, user } = useSession();
  if (status === 'loading') return <Spinner />;
  return <Navigate to={status === 'authenticated' && user ? HOME[user.role] : '/login'} replace />;
}

const router = createBrowserRouter([
  { path: '/', element: <RootRedirect /> },
  { path: '/login', element: <Login /> },
  { path: '/register', element: <Register /> },
  {
    path: '/mother',
    element: <Guard role="MOTHER"><MotherLayout /></Guard>,
    children: [
      { index: true, element: <MotherHome /> },
      { path: 'sos', element: <SosScreen /> },
      { path: 'sos/:id', element: <SosScreen /> },
      { path: 'checkin', element: <CheckinWizard mode="MOTHER_APP" /> },
      { path: 'checkin/:id', element: <CheckinResult /> },
      { path: 'reminders', element: <MotherReminders /> },
      { path: 'health', element: <MotherHealth /> },
      { path: 'contacts', element: <MotherContacts /> },
      { path: 'asha', element: <MotherAsha /> },
      { path: 'hospitals', element: <MotherHospitals /> },
      { path: 'notifications', element: <Notifications /> },
      { path: 'profile', element: <MotherProfile /> },
      { path: 'emergencies', element: <MotherEmergencies /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: 'more', element: <MotherMore /> },
    ],
  },
  {
    path: '/asha',
    element: <Guard role="ASHA"><AshaLayout /></Guard>,
    children: [
      { index: true, element: <AshaDashboard /> },
      { path: 'patients', element: <AshaPatients /> },
      { path: 'patients/new', element: <AshaNewPatient /> },
      { path: 'patients/:id', element: <AshaPatientDetail /> },
      { path: 'patients/:id/visit', element: <AshaVisitForm /> },
      { path: 'patients/:id/checkin', element: <CheckinWizard mode="ASHA_VISIT" /> },
      { path: 'checkin/:id', element: <CheckinResult /> },
      { path: 'hospitals', element: <MotherHospitals /> },
      { path: 'alerts', element: <AshaAlerts /> },
      { path: 'notifications', element: <Notifications /> },
      { path: 'settings', element: <SettingsPage /> },
    ],
  },
  {
    path: '/admin',
    element: <Guard role="ADMIN"><AdminLayout /></Guard>,
    children: [
      { index: true, element: <AdminDashboard /> },
      { path: 'patients', element: <AdminPatients /> },
      { path: 'asha', element: <AdminAsha /> },
      { path: 'users', element: <AdminUsers /> },
      { path: 'hospitals', element: <AdminHospitals /> },
      { path: 'emergencies', element: <AdminEmergencies /> },
      { path: 'reports', element: <AdminReports /> },
      { path: 'audit', element: <AdminAudit /> },
      { path: 'settings', element: <AdminSettings /> },
    ],
  },
  { path: '*', element: <RootRedirect /> },
]);

export function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = useSession((s) => s.status);
  const lang = useSettings((s) => s.language);

  useEffect(() => {
    (async () => {
      try {
        await initDb();
        await useSettings.getState().load();
        await useSession.getState().bootstrap();
        await startNetworkMonitor();
        await setupChannels();
        setReady(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    if (!ready || status !== 'authenticated') return;
    void startAutoSync();
    void reconcileNativeSos();
    void registerPush();
  }, [ready, status]);

  if (error)
    return (
      <div className="p-6">
        <h1 className="text-xl font-bold text-red-700">MatruRaksha could not start</h1>
        <p className="mt-2 text-muted">{error}</p>
        <a href="tel:108" className="mt-6 block rounded-xl bg-red-600 p-4 text-center text-lg font-bold text-white">Call 108</a>
      </div>
    );
  if (!ready) return <Spinner />;
  return <RouterProvider router={router} />;
}
