import type { ReactNode } from 'react';
import type { ApiMode } from '../api/client.js';
import { NAV_ITEMS, type AppScreen } from '../app-model.js';
import { hapticSelection } from '../session/telegram-runtime.js';
import { ThemeToggle } from './ThemeToggle.js';

interface AppShellProps {
  screen: AppScreen;
  onNavigate: (screen: AppScreen) => void;
  firstName: string;
  mode: ApiMode;
  streakDays?: number | null;
  reminderEnabled?: boolean;
  children: ReactNode;
}

function NavigationIcon({ screen }: { screen: AppScreen }) {
  if (screen === 'home') {
    return (
      <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24">
        <path
          d="m3.5 10 8.5-7 8.5 7v10a1 1 0 0 1-1 1h-5v-6h-5v6h-5a1 1 0 0 1-1-1V10Z"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
        />
      </svg>
    );
  }
  if (screen === 'goals') {
    return (
      <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="12" cy="12" r="4.5" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="12" cy="12" fill="currentColor" r="1.2" />
      </svg>
    );
  }
  if (screen === 'tasks') {
    return (
      <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24">
        <path d="M8 5h11M8 12h11M8 19h11" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
        <path
          d="m3.5 5 .8.8L5.8 4m-2.3 8 .8.8 1.5-1.8m-2.3 8 .8.8 1.5-1.8"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
        />
      </svg>
    );
  }
  if (screen === 'stats') {
    return (
      <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24">
        <path
          d="M4 19.5h16M6.5 16V11m5 5V5m5 11V8"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="2"
        />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24">
      <circle cx="12" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M4.5 20a7.5 7.5 0 0 1 15 0" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
    </svg>
  );
}

function HeaderFlameIcon() {
  return (
    <svg aria-hidden="true" className="size-4 shrink-0" fill="none" viewBox="0 0 24 24">
      <path
        d="M12.4 3.2c.6 2.8-.8 4.6-2 6-1.4 1.6-2.4 3-2.4 5a4.5 4.5 0 0 0 9 0c0-2.8-1.5-4.7-2.6-6.2-.5-.7-1-1.4-1.2-2.2-.3.9-.8 1.7-1.6 2.3.5-1.5 1.1-3.1.8-4.9Z"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.9"
      />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg aria-hidden="true" className="size-4.5" fill="none" viewBox="0 0 24 24">
      <path
        d="M6 10a6 6 0 1 1 12 0c0 3.5 1.5 5 2 5.5H4c.5-.5 2-2 2-5.5Z"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
      <path
        d="M9.5 18.5a2.5 2.5 0 0 0 5 0"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="1.8"
      />
    </svg>
  );
}

export function AppShell({
  screen,
  onNavigate,
  firstName,
  mode,
  streakDays = null,
  reminderEnabled = false,
  children,
}: AppShellProps) {
  const initial = firstName.trim().charAt(0).toLocaleUpperCase('uz') || 'G';

  return (
    <div className="goaly-dashboard" data-api-mode={mode}>
      <a
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-[var(--goaly-surface)] focus:px-4 focus:py-2 focus:text-[var(--goaly-text)] focus:shadow-[var(--goaly-shadow)]"
        href="#main-content"
      >
        Asosiy mazmunga o‘tish
      </a>

      <header className="goaly-header">
        <div className="goaly-brand">
          <span aria-hidden="true" className="goaly-logo">
            G
          </span>
          <div className="goaly-brand-text">
            <p className="goaly-brand-name">GOALY AI</p>
            <p className="goaly-brand-subtitle">Maqsadlaringiz sari</p>
          </div>
        </div>

        <div className="goaly-header-actions">
          {streakDays !== null && (
            <button
              aria-label={`Joriy seriya: ${streakDays} kun. Statistikaga o‘tish`}
              className="goaly-streak-badge"
              onClick={() => onNavigate('stats')}
              title="Joriy seriya"
              type="button"
            >
              <HeaderFlameIcon />
              <span>{streakDays} kun</span>
            </button>
          )}

          <ThemeToggle iconOnly />

          <button
            aria-label={
              reminderEnabled
                ? 'Eslatmalar yoqilgan. Profil sozlamalarini ochish'
                : 'Eslatmalar o‘chirilgan. Profil sozlamalarini ochish'
            }
            className="goaly-icon-button"
            onClick={() => onNavigate('profile')}
            title={reminderEnabled ? 'Eslatmalar faol' : 'Eslatma sozlamalari'}
            type="button"
          >
            <BellIcon />
            {reminderEnabled && <span aria-hidden="true" className="goaly-icon-dot" />}
          </button>

          <button
            aria-label={`Profil: ${firstName}`}
            className="goaly-icon-button goaly-avatar-button"
            onClick={() => onNavigate('profile')}
            title={firstName}
            type="button"
          >
            {initial}
          </button>
        </div>
      </header>

      <main className="goaly-main goaly-screen-enter" id="main-content" key={screen}>
        {children}
      </main>

      <nav aria-label="Asosiy navigatsiya" className="goaly-bottom-nav">
        {NAV_ITEMS.map((item) => {
          const active = screen === item.id;
          return (
            <button
              aria-current={active ? 'page' : undefined}
              className={`goaly-nav-item ${active ? 'active' : ''}`}
              key={item.id}
              onClick={() => {
                if (!active) hapticSelection();
                onNavigate(item.id);
              }}
              type="button"
            >
              <span className="goaly-nav-icon">
                <NavigationIcon screen={item.id} />
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
