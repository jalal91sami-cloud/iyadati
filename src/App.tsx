import { useEffect, useState } from 'react';
import { Home } from './screens/Home';
import { Reception } from './screens/Reception';
import { Doctor } from './screens/Doctor';
import { TvDisplay } from './screens/TvDisplay';
import { Settings } from './screens/Settings';
import { navigate, useRoute } from './hooks/useUi';
import { getClinicId, getSession, hasStaffSession, startSession } from './lib/clinic';
import { Showcase } from './screens/Showcase';
import { AdminLogin } from './screens/AdminLogin';
import { isAdminSignedIn } from './lib/admin';
import { ensureDemoData } from './lib/demo';
import { syncStore } from './sync/state';
import { openDb } from './lib/db';
import { refreshPending, startCloudSync } from './sync/cloud';
import type { Role } from './lib/types';

const ROLE_ROUTES: Role[] = ['reception', 'doctor', 'tv'];

export default function App() {
  const route = useRoute();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        if ((await openDb()) === 'memory') syncStore.set({ memoryOnly: true });
        const mode = syncStore.get().mode;
        if (mode === 'demo') await ensureDemoData();
        if (mode === 'cloud') startCloudSync(getClinicId());
        await refreshPending();
        // دخول تلقائي لروابط "فتح الشاشات" في وضع التجربة فقط
        const auto = /[?&]auto=1/.test(location.hash);
        const r = route as Role;
        if (auto && mode === 'demo' && ROLE_ROUTES.includes(r)) {
          startSession(r, getClinicId(), r === 'tv');
          history.replaceState(null, '', `#/${r}`);
        }
        setReady(true);
      } catch (e) {
        setError((e as Error).message);
      }
    })();
    const on = () => syncStore.set({ online: true });
    const off = () => syncStore.set({ online: false });
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (error)
    return (
      <div className="grid h-full place-items-center p-6 text-center">
        <div className="card max-w-md p-6">
          <h1 className="mb-2 text-lg font-bold text-danger">تعذر فتح قاعدة البيانات المحلية</h1>
          <p className="text-sm text-slate-500">{error}</p>
          <p className="mt-2 text-sm text-slate-500">تأكد من أن المتصفح لا يعمل في وضع التصفح الخاص وأن التخزين مسموح.</p>
        </div>
      </div>
    );
  if (!isAdminSignedIn()) return <AdminLogin />;
  if (!ready) return <Splash />;

  const clinicId = getClinicId();
  const role = route as Role | 'settings' | 'showcase' | '';

  if (role === '') return <Home />;
  if (role === 'showcase') return <Showcase />;
  if (role === 'settings') {
    if (!hasStaffSession(clinicId)) return <Home presetRole="reception" />;
    return <Settings clinicId={clinicId} />;
  }
  if (ROLE_ROUTES.includes(role as Role)) {
    const session = getSession(role as Role);
    if (!session || session.clinicId !== clinicId) return <Home presetRole={role as Role} />;
    if (role === 'reception') return <Reception clinicId={clinicId} />;
    if (role === 'doctor') return <Doctor clinicId={clinicId} />;
    return <TvDisplay clinicId={clinicId} />;
  }
  navigate('');
  return null;
}

function Splash() {
  return (
    <div className="grid h-full place-items-center">
      <img src="./icons/icon-192.png" alt="عيادتي" className="h-24 w-24 animate-pulse rounded-3xl bg-white p-1" />
    </div>
  );
}
