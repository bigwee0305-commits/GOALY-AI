import { useTheme } from '../theme/ThemeProvider.js';
import type { ThemePreference } from '../theme/theme-model.js';

function SunIcon() {
  return (
    <svg aria-hidden="true" className="size-4.5" fill="none" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M12 2.5v2.25M12 19.25v2.25M4.75 12H2.5M21.5 12h-2.25M5.64 5.64l1.59 1.59M16.77 16.77l1.59 1.59M18.36 5.64l-1.59 1.59M7.23 16.77l-1.59 1.59"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="1.8"
      />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg aria-hidden="true" className="size-4.5" fill="none" viewBox="0 0 24 24">
      <path
        d="M20.2 14.2A8.2 8.2 0 0 1 9.8 3.8a8.2 8.2 0 1 0 10.4 10.4Z"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      />
    </svg>
  );
}

export function ThemeToggle({
  className = '',
  iconOnly = false,
}: {
  className?: string;
  iconOnly?: boolean;
}) {
  const { resolvedTheme, toggleTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const label = isDark ? 'Yorug‘ mavzuga o‘tish' : 'Tungi mavzuga o‘tish';

  if (iconOnly) {
    return (
      <button
        aria-label={label}
        className={`goaly-icon-button ${className}`}
        onClick={toggleTheme}
        title={label}
        type="button"
      >
        {isDark ? <SunIcon /> : <MoonIcon />}
      </button>
    );
  }

  return (
    <button
      aria-label={label}
      className={`inline-flex min-h-10 min-w-10 items-center justify-center gap-2 rounded-xl border border-[var(--goaly-border-default)] bg-[var(--goaly-bg-surface)] px-2.5 text-xs font-medium text-[var(--goaly-text-secondary)] shadow-[var(--goaly-shadow-sm)] transition-colors hover:border-[var(--goaly-border-strong)] hover:bg-[var(--goaly-bg-surface-hover)] hover:text-[var(--goaly-text-primary)] sm:px-3 ${className}`}
      onClick={toggleTheme}
      title={label}
      type="button"
    >
      {isDark ? <SunIcon /> : <MoonIcon />}
      <span className="hidden sm:inline">{isDark ? 'Yorug‘' : 'Tungi'}</span>
    </button>
  );
}

const THEME_OPTIONS: ReadonlyArray<{ value: ThemePreference; label: string }> = [
  { value: 'system', label: 'Tizim' },
  { value: 'light', label: 'Yorug‘' },
  { value: 'dark', label: 'Tungi' },
];

export function ThemeModeSelector({ className = '' }: { className?: string }) {
  const { preference, setPreference } = useTheme();

  return (
    <div
      aria-label="Mavzu tanlovi"
      className={`inline-grid grid-cols-3 gap-1 rounded-xl border border-[var(--goaly-border-subtle)] bg-[var(--goaly-bg-surface-subtle)] p-1 ${className}`}
      role="radiogroup"
    >
      {THEME_OPTIONS.map((option) => {
        const active = preference === option.value;
        return (
          <button
            aria-checked={active}
            className={`min-h-9 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              active
                ? 'goaly-btn-primary'
                : 'text-[var(--goaly-text-muted)] hover:text-[var(--goaly-text-primary)]'
            }`}
            key={option.value}
            onClick={() => setPreference(option.value)}
            role="radio"
            type="button"
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
