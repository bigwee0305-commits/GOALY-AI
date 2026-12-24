import type { ReactNode } from 'react';

export function PageHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="mb-7 max-w-3xl">
      <p className="mb-2 text-xs font-semibold tracking-[0.14em] text-emerald-300 uppercase">{eyebrow}</p>
      <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">{title}</h1>
      <p className="mt-2 text-sm leading-6 text-slate-400 sm:text-base">{description}</p>
    </div>
  );
}

export function SurfaceCard({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-sm sm:p-6 ${className}`}>{children}</section>;
}

export function DemoLabel({ children = 'Namuna ma’lumot' }: { children?: ReactNode }) {
  return (
    <span className="inline-flex rounded-full border border-amber-800/70 bg-amber-950/50 px-2.5 py-1 text-[11px] font-medium text-amber-200">
      {children}
    </span>
  );
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <div
      aria-label={label}
      aria-valuemax={100}
      aria-valuemin={0}
      aria-valuenow={value}
      className="h-2 overflow-hidden rounded-full bg-slate-800"
      role="progressbar"
    >
      <div className="h-full rounded-full bg-emerald-400" style={{ width: `${value}%` }} />
    </div>
  );
}
