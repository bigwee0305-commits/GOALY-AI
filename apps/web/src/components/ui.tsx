import {
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

/* -------------------------------------------------------------------------- */
/* Page Container & Heading                                                   */
/* -------------------------------------------------------------------------- */

export function PageContainer({
  children,
  className = '',
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <main
      className={`mx-auto w-full max-w-[var(--goaly-container-max)] px-[max(var(--goaly-safe-left),1rem)] pb-[calc(7rem+var(--goaly-safe-bottom))] pt-6 sm:px-6 sm:pt-8 lg:px-8 ${className}`}
      id={id}
    >
      {children}
    </main>
  );
}

export function PageHeading({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-3xl">
        <p className="mb-2 text-xs font-semibold tracking-[0.14em] text-[var(--goaly-accent-text)] uppercase">
          {eyebrow}
        </p>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--goaly-text-primary)] sm:text-3xl">
          {title}
        </h1>
        <p className="mt-2 text-sm leading-6 text-[var(--goaly-text-muted)] sm:text-base">
          {description}
        </p>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Surface Card                                                               */
/* -------------------------------------------------------------------------- */

export type SurfaceCardVariant = 'default' | 'elevated' | 'gradient' | 'subtle';
export type SurfaceCardPadding = 'none' | 'sm' | 'md' | 'lg';

const CARD_VARIANTS: Record<SurfaceCardVariant, string> = {
  default:
    'border-[var(--goaly-border-subtle)] bg-[var(--goaly-bg-surface)] shadow-[var(--goaly-shadow-sm)]',
  elevated:
    'border-[var(--goaly-border-default)] bg-[var(--goaly-bg-surface-elevated)] shadow-[var(--goaly-shadow-md)]',
  gradient:
    'goaly-surface-gradient border-[var(--goaly-accent-border)] shadow-[var(--goaly-shadow-md)]',
  subtle: 'border-[var(--goaly-border-subtle)] bg-[var(--goaly-bg-surface-subtle)]',
};

const CARD_PADDINGS: Record<SurfaceCardPadding, string> = {
  none: '',
  sm: 'p-4',
  md: 'p-5 sm:p-6',
  lg: 'p-6 sm:p-7',
};

export function SurfaceCard({
  children,
  className = '',
  variant = 'default',
  padding = 'md',
}: {
  children: ReactNode;
  className?: string;
  variant?: SurfaceCardVariant;
  padding?: SurfaceCardPadding;
}) {
  return (
    <section
      className={`rounded-2xl border backdrop-blur-sm transition-colors ${CARD_VARIANTS[variant]} ${CARD_PADDINGS[padding]} ${className}`}
    >
      {children}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Button                                                                     */
/* -------------------------------------------------------------------------- */

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'goaly-btn-primary border border-transparent',
  secondary:
    'border border-[var(--goaly-border-default)] bg-[var(--goaly-bg-surface)] text-[var(--goaly-text-primary)] shadow-[var(--goaly-shadow-sm)] hover:border-[var(--goaly-border-strong)] hover:bg-[var(--goaly-bg-surface-hover)]',
  ghost:
    'border border-transparent bg-transparent text-[var(--goaly-text-secondary)] hover:bg-[var(--goaly-bg-surface-hover)] hover:text-[var(--goaly-text-primary)]',
  danger:
    'border border-[var(--goaly-danger-border)] bg-[var(--goaly-danger-soft)] text-[var(--goaly-danger-text)] hover:brightness-110',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'min-h-9 rounded-lg px-3 py-1.5 text-xs',
  md: 'min-h-11 rounded-xl px-4 py-2 text-sm',
  lg: 'min-h-12 rounded-xl px-5 py-2.5 text-sm sm:text-base',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  loading?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  loading = false,
  disabled,
  className = '',
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center gap-2 font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-55 ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${fullWidth ? 'w-full' : ''} ${loading ? 'cursor-wait' : ''} ${className}`}
      disabled={disabled || loading}
      type={type}
      {...props}
    >
      {children}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Badge & DemoLabel                                                          */
/* -------------------------------------------------------------------------- */

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';
export type BadgeSize = 'sm' | 'md';

const BADGE_TONES: Record<BadgeTone, string> = {
  neutral:
    'border-[var(--goaly-border-default)] bg-[var(--goaly-bg-surface-subtle)] text-[var(--goaly-text-secondary)]',
  accent:
    'border-[var(--goaly-accent-border)] bg-[var(--goaly-accent-soft)] text-[var(--goaly-accent-text)]',
  success:
    'border-[var(--goaly-success-border)] bg-[var(--goaly-success-soft)] text-[var(--goaly-success-text)]',
  warning:
    'border-[var(--goaly-warning-border)] bg-[var(--goaly-warning-soft)] text-[var(--goaly-warning-text)]',
  danger:
    'border-[var(--goaly-danger-border)] bg-[var(--goaly-danger-soft)] text-[var(--goaly-danger-text)]',
  info: 'border-[var(--goaly-info-border)] bg-[var(--goaly-info-soft)] text-[var(--goaly-info-text)]',
};

const BADGE_SIZES: Record<BadgeSize, string> = {
  sm: 'px-2.5 py-0.5 text-[11px]',
  md: 'px-3 py-1 text-xs',
};

export function Badge({
  children,
  tone = 'neutral',
  size = 'sm',
  className = '',
}: {
  children: ReactNode;
  tone?: BadgeTone;
  size?: BadgeSize;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium leading-tight ${BADGE_TONES[tone]} ${BADGE_SIZES[size]} ${className}`}
    >
      {children}
    </span>
  );
}

export function DemoLabel({ children = 'Namuna ma’lumot' }: { children?: ReactNode }) {
  return <Badge tone="warning">{children}</Badge>;
}

/* -------------------------------------------------------------------------- */
/* Form Controls (Field, Input, Select, Textarea)                             */
/* -------------------------------------------------------------------------- */

const CONTROL_BASE_CLASS =
  'min-h-11 w-full rounded-xl border bg-[var(--goaly-bg-surface-subtle)] px-3.5 py-2 text-sm text-[var(--goaly-text-primary)] placeholder:text-[var(--goaly-text-muted)] transition-colors focus:border-[var(--goaly-accent-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--goaly-focus-ring-soft)] disabled:cursor-not-allowed disabled:opacity-55';

function controlBorderClass(invalid?: boolean): string {
  return invalid
    ? 'border-[var(--goaly-danger-solid)]'
    : 'border-[var(--goaly-border-default)]';
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
  className = '',
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      <label
        className="block text-sm font-medium text-[var(--goaly-text-secondary)]"
        htmlFor={htmlFor}
      >
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-xs font-medium text-[var(--goaly-danger-text)]" role="alert">
          {error}
        </p>
      ) : (
        hint && <p className="text-xs text-[var(--goaly-text-muted)]">{hint}</p>
      )}
    </div>
  );
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export function Input({ invalid = false, className = '', ...props }: InputProps) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={`${CONTROL_BASE_CLASS} ${controlBorderClass(invalid)} ${className}`}
      {...props}
    />
  );
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
}

export function Select({ invalid = false, className = '', children, ...props }: SelectProps) {
  return (
    <select
      aria-invalid={invalid || undefined}
      className={`${CONTROL_BASE_CLASS} ${controlBorderClass(invalid)} ${className}`}
      {...props}
    >
      {children}
    </select>
  );
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export function Textarea({ invalid = false, className = '', ...props }: TextareaProps) {
  return (
    <textarea
      aria-invalid={invalid || undefined}
      className={`${CONTROL_BASE_CLASS} min-h-24 resize-y ${controlBorderClass(invalid)} ${className}`}
      {...props}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* Progress Indicator                                                         */
/* -------------------------------------------------------------------------- */

export type ProgressTone = 'brand' | 'success' | 'warning' | 'danger';
export type ProgressSize = 'sm' | 'md' | 'lg';

const PROGRESS_SIZES: Record<ProgressSize, string> = {
  sm: 'h-1.5',
  md: 'h-2',
  lg: 'h-3',
};

const PROGRESS_FILL_STYLE: Record<ProgressTone, string> = {
  brand: 'var(--goaly-gradient-progress)',
  success: 'var(--goaly-success-solid)',
  warning: 'var(--goaly-warning-solid)',
  danger: 'var(--goaly-danger-solid)',
};

export function ProgressBar({
  value,
  label,
  size = 'md',
  tone = 'brand',
  showValue = false,
  className = '',
}: {
  value: number;
  label: string;
  size?: ProgressSize;
  tone?: ProgressTone;
  showValue?: boolean;
  className?: string;
}) {
  const safeValue = clampProgress(value);
  return (
    <div className={className}>
      {showValue && (
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="font-medium text-[var(--goaly-text-secondary)]">{label}</span>
          <span className="font-semibold tabular-nums text-[var(--goaly-text-primary)]">
            {safeValue}%
          </span>
        </div>
      )}
      <div
        aria-label={label}
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={safeValue}
        className={`w-full overflow-hidden rounded-full bg-[var(--goaly-progress-track)] ${PROGRESS_SIZES[size]}`}
        role="progressbar"
      >
        <div
          className="h-full rounded-full transition-[width] duration-300"
          style={{ width: `${safeValue}%`, background: PROGRESS_FILL_STYLE[tone] }}
        />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Progress Ring                                                              */
/* -------------------------------------------------------------------------- */

export function ProgressRing({
  value,
  label,
  sublabel,
  size = 124,
  strokeWidth = 10,
  tone = 'brand',
  className = '',
}: {
  value: number;
  label: string;
  sublabel?: string;
  size?: number;
  strokeWidth?: number;
  tone?: ProgressTone;
  className?: string;
}) {
  const safeValue = clampProgress(value);
  const gradientId = useId();
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (safeValue / 100) * circumference;

  const strokeColor =
    tone === 'brand'
      ? `url(#${gradientId})`
      : tone === 'success'
        ? 'var(--goaly-success-solid)'
        : tone === 'warning'
          ? 'var(--goaly-warning-solid)'
          : 'var(--goaly-danger-solid)';

  return (
    <div
      aria-label={label}
      aria-valuemax={100}
      aria-valuemin={0}
      aria-valuenow={safeValue}
      className={`relative inline-grid shrink-0 place-items-center ${className}`}
      role="progressbar"
      style={{ width: size, height: size }}
    >
      <svg aria-hidden="true" className="-rotate-90" height={size} viewBox={`0 0 ${size} ${size}`} width={size}>
        {tone === 'brand' && (
          <defs>
            <linearGradient id={gradientId} x1="0%" x2="100%" y1="0%" y2="100%">
              <stop offset="0%" stopColor="var(--goaly-accent-primary)" />
              <stop offset="55%" stopColor="var(--goaly-accent-secondary)" />
              <stop offset="100%" stopColor="var(--goaly-accent-tertiary)" />
            </linearGradient>
          </defs>
        )}
        <circle
          cx={size / 2}
          cy={size / 2}
          fill="none"
          r={radius}
          stroke="var(--goaly-progress-track)"
          strokeWidth={strokeWidth}
        />
        <circle
          className="transition-[stroke-dashoffset] duration-500 ease-out"
          cx={size / 2}
          cy={size / 2}
          fill="none"
          r={radius}
          stroke={strokeColor}
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          strokeWidth={strokeWidth}
        />
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-2xl font-bold tracking-tight tabular-nums text-[var(--goaly-text-primary)]">
          {safeValue}%
        </span>
        {sublabel && (
          <span className="mt-0.5 text-[11px] font-medium text-[var(--goaly-text-muted)]">
            {sublabel}
          </span>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Empty State & Skeleton                                                     */
/* -------------------------------------------------------------------------- */

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
  className = '',
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--goaly-border-default)] bg-[var(--goaly-bg-surface-subtle)] text-center ${compact ? 'px-4 py-6' : 'px-5 py-9'} ${className}`}
    >
      {icon && (
        <span
          aria-hidden="true"
          className="mb-3 grid size-11 place-items-center rounded-2xl border border-[var(--goaly-accent-border)] bg-[var(--goaly-accent-soft)] text-[var(--goaly-accent-text)]"
        >
          {icon}
        </span>
      )}
      <h3 className="text-sm font-semibold text-[var(--goaly-text-primary)] sm:text-base">
        {title}
      </h3>
      <p className="mt-1.5 max-w-sm text-xs leading-5 text-[var(--goaly-text-muted)] sm:text-sm">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`goaly-skeleton rounded-xl border border-[var(--goaly-border-subtle)] bg-[var(--goaly-bg-surface-subtle)] ${className}`}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* Status Banner                                                              */
/* -------------------------------------------------------------------------- */

export function StatusBanner({
  tone = 'info',
  title,
  children,
  className = '',
}: {
  tone?: 'info' | 'success' | 'warning' | 'danger';
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  const role = tone === 'danger' || tone === 'warning' ? 'alert' : 'status';
  return (
    <div
      className={`rounded-xl border px-4 py-3 text-sm ${BADGE_TONES[tone]} ${className}`}
      role={role}
    >
      {title && <p className="font-semibold">{title}</p>}
      <div className={title ? 'mt-1' : ''}>{children}</div>
    </div>
  );
}
