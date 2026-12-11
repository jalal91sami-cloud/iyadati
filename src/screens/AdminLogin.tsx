import { useState } from 'react';
import { ThemeToggle, Icon } from '../components/ui';
import { adminSignIn, checkAdmin } from '../lib/admin';

/** شاشة دخول المدير — تظهر قبل أي شيء آخر في التطبيق */
export function AdminLogin() {
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const ok = await checkAdmin(user, pass);
    setBusy(false);
    if (ok) adminSignIn();
    else {
      setErr('اسم المستخدم أو كلمة المرور غير صحيحة');
      setPass('');
    }
  };

  return (
    <div className="flex min-h-full flex-col bg-gradient-to-b from-sky-50 to-canvas dark:from-[#0b1220] dark:to-[#0b1220]">
      <div className="mx-auto flex w-full max-w-md justify-end px-5 pt-5">
        <ThemeToggle />
      </div>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 pb-16">
        <div className="mb-6 flex flex-col items-center text-center">
          <img src="./icons/icon-192.png" alt="" className="mb-3 h-20 w-20 rounded-3xl bg-white p-1 shadow-xl shadow-sky-900/10" />
          <h1 className="text-3xl font-bold brand-text">عيادتي</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">نظام إدارة العيادات والانتظار</p>
        </div>
        <form onSubmit={submit} className="card space-y-4 p-6">
          <div className="flex items-center gap-2 text-lg font-bold">
            <Icon.Lock className="h-5 w-5 text-brand-600" /> دخول المدير
          </div>
          <div>
            <label className="label" htmlFor="admin-user">اسم المستخدم</label>
            <input id="admin-user" className="input" dir="ltr" autoComplete="username" autoFocus value={user} onChange={(e) => { setUser(e.target.value); setErr(''); }} />
          </div>
          <div>
            <label className="label" htmlFor="admin-pass">كلمة المرور</label>
            <div className="relative">
              <input
                id="admin-pass"
                className="input pe-16"
                dir="ltr"
                type={show ? 'text' : 'password'}
                autoComplete="current-password"
                value={pass}
                onChange={(e) => { setPass(e.target.value); setErr(''); }}
              />
              <button type="button" className="absolute end-2 top-1/2 -translate-y-1/2 text-xs font-semibold text-brand-600" onClick={() => setShow((s) => !s)}>
                {show ? 'إخفاء' : 'إظهار'}
              </button>
            </div>
          </div>
          {err && <p className="text-sm font-semibold text-danger">{err}</p>}
          <button className="btn-primary w-full !py-3 text-lg" disabled={busy || !user || !pass}>
            دخول
          </button>
        </form>
      </div>
    </div>
  );
}
