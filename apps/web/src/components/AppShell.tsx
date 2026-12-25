import type { ReactNode } from 'react';
import type { ApiMode } from '../api/client.js';
import { NAV_ITEMS, type AppScreen } from '../app-model.js';

interface AppShellProps {
  screen: AppScreen;
  onNavigate: (screen: AppScreen) => void;
  firstName: string;
  mode: ApiMode;
  children: ReactNode;
}

function NavigationIcon({ screen }: { screen: AppScreen }) {
  if (screen === 'home') {
    return (
      <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24">
        <path d="m3.5 10 8.5-7 8.5 7v10a1 1 0 0 1-1 1h-5v-6h-5v6h-5a1 1 0 0 1-1-1V10Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" />
      </svg>
    );
  }
  if (screen === 'goals') {
    return (
      <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.7" />
        <circle cx="12" cy="12" r="4.5" stroke="currentColor" strokeWidth="1.7" />
        <circle cx="12" cy="12" r="1" fill="currentColor" />
      </svg>
    );
  }
  if (screen === 'tasks') {
    return (
      <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24">
        <path d="M8 5h11M8 12h11M8 19h11" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
        <path d="m3.5 5 .8.8L5.8 4m-2.3 8 .8.8 1.5-1.8m-2.3 8 .8.8 1.5-1.8" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" />
      </svg>
    );
  }
  if (screen === 'stats') {
    return (
      <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24">
        <path d="M4 19.5h16M6.5 16V11m5 5V5m5 11V8" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24">
      <circle cx="12" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="M4.5 20a7.5 7.5 0 0 1 15 0" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
    </svg>
  );
}

export function AppShell({ screen, onNavigate, firstName, mode, children }: AppShellProps) {
  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100">
      <a className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-slate-950" href="#main-content">
        Asosiy mazmunga o‘tish
      </a>
      <header className="border-b border-slate-800/90 bg-slate-950/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-400 font-bold text-slate-950">G</span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold tracking-wide text-white">GOALY AI</p>
              <p className="truncate text-xs text-slate-500">Maqsadlaringiz sari</p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            {mode !== 'telegram' && (
              <span className="rounded-full border border-amber-700/70 bg-amber-950/60 px-2.5 py-1 text-[11px] font-medium text-amber-200 sm:px-3 sm:text-xs">
                Demo rejimi · sintetik ma’lumot
              </span>
            )}
            <span aria-hidden="true" className="grid size-9 place-items-center rounded-full border border-slate-700 bg-slate-900 text-sm font-semibold text-emerald-300">
              {firstName.trim().charAt(0).toLocaleUpperCase('uz') || 'G'}
            </span>
            <span className="hidden max-w-32 truncate text-sm text-slate-300 sm:block">{firstName}</span>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-7 sm:px-6 sm:pt-9 lg:px-8" id="main-content">
        {children}
      </main>

      <nav aria-label="Asosiy navigatsiya" className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800 bg-slate-950/95 px-3 pb-[max(env(safe-area-inset-bottom),0.5rem)] pt-2 backdrop-blur md:sticky md:bottom-3 md:mx-auto md:mb-3 md:w-fit md:rounded-2xl md:border md:px-4">
        <ul className="mx-auto grid max-w-3xl grid-cols-5 gap-1 md:min-w-[46rem]">
          {NAV_ITEMS.map((item) => {
            const active = screen === item.id;
            return (
              <li key={item.id}>
                <button
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-12 w-full flex-col items-center justify-center gap-1 rounded-xl px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 sm:flex-row sm:gap-2 sm:text-sm ${active ? 'bg-emerald-400/10 text-emerald-300' : 'text-slate-400 hover:bg-slate-900 hover:text-slate-100'}`}
                  onClick={() => onNavigate(item.id)}
                  type="button"
                >
                  <NavigationIcon screen={item.id} />
                  <span>{item.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
