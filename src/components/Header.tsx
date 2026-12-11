import type { ReactNode } from 'react';
import { ConnectionBadge, Icon, Logo, ThemeToggle } from './ui';
import { lockSession } from '../lib/clinic';
import { navigate } from '../hooks/useUi';
import type { Clinic, Role } from '../lib/types';

export function Header({ clinic, title, role, children }: { clinic?: Clinic; title: string; role?: Role; children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/85 backdrop-blur dark:border-slate-800 dark:bg-[#0b1220]/85">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-3 px-4 py-2.5">
        <button onClick={() => navigate('')} className="shrink-0" title="الرئيسية">
          <Logo size={38} sub={clinic?.name ?? 'IYADATI'} />
        </button>
        <div className="hidden h-8 w-px bg-slate-200 sm:block dark:bg-slate-700" />
        <h1 className="text-base font-semibold text-slate-700 dark:text-slate-200">{title}</h1>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <ConnectionBadge />
          {children}
          <ThemeToggle />
          <button
            className="btn-ghost !px-3"
            title="قفل الشاشة"
            onClick={() => {
              lockSession(role);
              navigate(role ?? '');
            }}
          >
            <Icon.Lock />
            <span className="hidden md:inline">قفل</span>
          </button>
        </div>
      </div>
    </header>
  );
}
