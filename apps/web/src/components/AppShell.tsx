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

function NavigationIcon({ screen, active }: { screen: AppScreen; active: boolean }) {
  if (screen === 'home') {
    return (
      <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24">
        <path
          d="m3.5 10.5 8.5-7 8.5 7V20a1.5 1.5 0 0 1-1.5 1.5h-4.5v-6h-5v6H5A1.5 1.5 0 0 1 3.5 20z"
          fill={active ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={active ? '1.6' : '2'}
        />
      </svg>
    );
  }
  if (screen === 'goals') {
    return (
      <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="2.1" />
        <circle cx="12" cy="12" fill="currentColor" r="3.5" />
      </svg>
    );
  }
  if (screen === 'diary') {
    return (
      <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24">
        <path
          d="M5 4.5A2.5 2.5 0 0 1 7.5 2H19v18H7.5A2.5 2.5 0 0 0 5 22V4.5Z"
          fill={active ? 'currentColor' : 'none'}
          fillOpacity={active ? '0.18' : '0'}
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
        <path
          d="M5 19.5A2.5 2.5 0 0 1 7.5 17H19"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
        <path
          d="M9.5 7.5h5.5M9.5 11.5h4"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="1.9"
        />
      </svg>
    );
  }
  if (screen === 'stats') {
    return (
      <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24">
        <rect fill="currentColor" height="8.5" rx="1.6" width="3.6" x="4.4" y="11" />
        <rect fill="currentColor" height="14" rx="1.6" width="3.6" x="10.2" y="5.5" />
        <rect fill="currentColor" height="11" rx="1.6" width="3.6" x="16" y="8.5" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24">
      <circle cx="12" cy="8" fill="currentColor" r="3.8" />
      <path d="M5 19.5a7 7 0 0 1 14 0" fill="currentColor" />
    </svg>
  );
}

function HeaderFlameIcon() {
  return (
    <svg aria-hidden="true" className="size-4 shrink-0" viewBox="0 0 24 24">
      <path
        d="M12.5 3.5c.6 2.8-.8 4.6-2 6-1.4 1.6-2.5 3-2.5 5a4.5 4.5 0 0 0 9 0c0-2.8-1.5-4.7-2.6-6.2-.5-.7-1-1.4-1.2-2.2-.3.9-.8 1.7-1.6 2.3.5-1.5 1.2-3.1.9-4.9"
        fill="currentColor"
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
        strokeWidth="2"
      />
      <path
        d="M9.5 18.5a2.5 2.5 0 0 0 5 0"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="2"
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
            <p className="goaly-brand-subtitle">Har kuni bir qadam oldinga</p>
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
                <NavigationIcon active={active} screen={item.id} />
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
