import { useEffect, useMemo, useState } from 'react';
import type { GoalSummary, GoalVisualTheme } from '@goaly/shared';
import {
  formatSelectedMonths,
  GOAL_HORIZON_LABELS,
  inferGoalHorizon,
  inferGoalVisualTheme,
} from '../catalog/plan-catalog.js';
import {
  computeDailyPrayerSchedule,
  type PrayerKey,
} from '../catalog/prayer-times.js';
import { formatCompactDeadline, formatMetricValue, getLocalIsoDate } from '../screens/home-model.js';
import { hapticImpact } from '../session/telegram-runtime.js';
import { clampProgress } from './ui.js';

/* -------------------------------------------------------------------------- */
/* Compact Visual Icon for Catalog Cards & Goal Headers                       */
/* -------------------------------------------------------------------------- */

export function VisualThemeMiniIcon({
  theme,
  className = 'size-8',
}: {
  theme: GoalVisualTheme;
  className?: string;
}) {
  switch (theme) {
    case 'water':
      return (
        <svg aria-hidden="true" className={className} viewBox="0 0 36 36">
          <rect fill="#0284c7" height="4.5" rx="1.5" width="10" x="13" y="3" />
          <rect fill="#e0f2fe" height="24" rx="6" stroke="#0284c7" strokeWidth="2" width="18" x="9" y="9" />
          <rect fill="#38bdf8" height="14" rx="4" width="14" x="11" y="17" />
          <circle cx="15.5" cy="23.5" fill="#ffffff" r="1.5" />
          <circle cx="20.5" cy="20.5" fill="#ffffff" r="1.2" />
        </svg>
      );
    case 'prayer':
      return (
        <svg aria-hidden="true" className={className} viewBox="0 0 36 36">
          <circle cx="18" cy="18" fill="#d1fae5" r="16" />
          <path
            d="M21.8 9.2a9 9 0 1 0 5 15.8 7.5 7.5 0 0 1-5-15.8Z"
            fill="#0f5c39"
          />
          <circle cx="24" cy="12" fill="#f59e0b" r="2" />
        </svg>
      );
    case 'savings':
      return (
        <svg aria-hidden="true" className={className} viewBox="0 0 36 36">
          <rect fill="#f4511e" height="6" rx="3" width="24" x="6" y="23" />
          <rect fill="#16a361" height="6" rx="3" width="22" x="7" y="15.5" />
          <rect fill="#5b3fe0" height="6" rx="3" width="18" x="9" y="8" />
          <circle cx="18" cy="18.5" fill="#ffffff" r="1.8" />
        </svg>
      );
    case 'book':
      return (
        <svg aria-hidden="true" className={className} viewBox="0 0 36 36">
          <rect fill="#ffffff" height="22" rx="3" stroke="#5b3fe0" strokeWidth="2" width="12" x="5" y="7" />
          <rect fill="#5b3fe0" height="22" rx="3" width="12" x="19" y="7" />
          <path d="M8.5 13h5M8.5 17.5h5M8.5 22h3.5" stroke="#5b3fe0" strokeLinecap="round" strokeWidth="1.8" />
          <path d="M22.5 13h5M22.5 17.5h5" stroke="#dcd2ff" strokeLinecap="round" strokeWidth="1.8" />
        </svg>
      );
    case 'running':
      return (
        <svg aria-hidden="true" className={className} viewBox="0 0 36 36">
          <rect fill="#ffedd5" height="28" rx="10" width="28" x="4" y="4" />
          <path d="M9 24c4-6 8-4 12-10l6-3" fill="none" stroke="#f4511e" strokeLinecap="round" strokeWidth="3" />
          <circle cx="26" cy="11" fill="#5b3fe0" r="3" />
          <circle cx="9" cy="24" fill="#f4511e" r="2.5" />
        </svg>
      );
    case 'fitness':
      return (
        <svg aria-hidden="true" className={className} viewBox="0 0 36 36">
          <rect fill="#f4511e" height="14" rx="2.5" width="4.5" x="5" y="11" />
          <rect fill="#5b3fe0" height="18" rx="2.5" width="4.5" x="9.5" y="9" />
          <rect fill="#1f2147" height="4" rx="2" width="8" x="14" y="16" />
          <rect fill="#5b3fe0" height="18" rx="2.5" width="4.5" x="22" y="9" />
          <rect fill="#f4511e" height="14" rx="2.5" width="4.5" x="26.5" y="11" />
        </svg>
      );
    case 'language':
      return (
        <svg aria-hidden="true" className={className} viewBox="0 0 36 36">
          <circle cx="18" cy="18" fill="#e0e7ff" r="14" stroke="#4338ca" strokeWidth="2" />
          <ellipse cx="18" cy="18" fill="none" rx="6.5" ry="13.5" stroke="#4338ca" strokeWidth="1.8" />
          <path d="M5 18h26M7.5 11.5h21M7.5 24.5h21" stroke="#4338ca" strokeWidth="1.6" />
        </svg>
      );
    case 'coding':
      return (
        <svg aria-hidden="true" className={className} viewBox="0 0 36 36">
          <rect fill="#1f2147" height="24" rx="7" width="28" x="4" y="6" />
          <path d="m14 14-4 4 4 4m8-8 4 4-4 4m-3-9-2 10" fill="none" stroke="#a9e8c4" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" />
        </svg>
      );
    case 'family':
      return (
        <svg aria-hidden="true" className={className} viewBox="0 0 36 36">
          <path
            d="M18 30s-11-6.8-11-14.6A6.4 6.4 0 0 1 18 11a6.4 6.4 0 0 1 11 4.4C29 23.2 18 30 18 30Z"
            fill="#f43f5e"
          />
          <circle cx="14.5" cy="15.5" fill="#fecdd3" r="2" />
        </svg>
      );
    case 'health':
      return (
        <svg aria-hidden="true" className={className} viewBox="0 0 36 36">
          <rect fill="#dcfce7" height="28" rx="9" width="28" x="4" y="4" />
          <path d="M18 10v16M10 18h16" stroke="#16a361" strokeLinecap="round" strokeWidth="4.5" />
        </svg>
      );
    case 'vision':
      return (
        <svg aria-hidden="true" className={className} viewBox="0 0 36 36">
          <polygon fill="#5b3fe0" points="4,30 16,10 28,30" />
          <polygon fill="#dcd2ff" points="16,10 12.2,16.5 16,15 19.8,16.5" />
          <polygon fill="#7c63f2" points="16,30 24,16 32,30" />
          <path d="M16 10V4l6 2.5-6 2.5" fill="#f4511e" stroke="#f4511e" strokeLinejoin="round" strokeWidth="1.5" />
        </svg>
      );
    default:
      return (
        <svg aria-hidden="true" className={className} viewBox="0 0 36 36">
          <circle cx="18" cy="18" fill="#ffcb8a" r="14" />
          <path
            d="M18.6 8.5c.7 3.4-1 5.6-2.4 7.3-1.7 1.9-3 3.6-3 6a5.4 5.4 0 0 0 10.8 0c0-3.4-1.8-5.7-3.1-7.5-.6-.8-1.2-1.7-1.5-2.6-.4 1.1-1 2-1.9 2.8.6-1.8 1.4-3.7 1.1-6Z"
            fill="#f4511e"
          />
        </svg>
      );
  }
}

/* -------------------------------------------------------------------------- */
/* Prayer Slot Resolution (synced from backend today_check_in_notes)          */
/* -------------------------------------------------------------------------- */

function extractCheckedPrayersFromNotes(notes: readonly string[] | undefined): PrayerKey[] {
  if (!notes || notes.length === 0) return [];
  const found = new Set<PrayerKey>();
  for (const raw of notes) {
    const lower = raw.toLowerCase();
    if (lower.includes('bomdod') || lower.includes('fajr')) found.add('bomdod');
    if (lower.includes('peshin') || lower.includes('dhuhr')) found.add('peshin');
    if (lower.includes('asr')) found.add('asr');
    if (lower.includes('shom') || lower.includes('maghrib')) found.add('shom');
    if (lower.includes('xufton') || lower.includes('isha')) found.add('xufton');
  }
  return [...found];
}

function getTodayPrayerStorageKey(goalId: string, dateStr: string): string {
  return `goaly:prayers:${goalId}:${dateStr}`;
}

function readCheckedPrayers(goalId: string, dateStr: string): PrayerKey[] {
  try {
    const raw = window.localStorage.getItem(getTodayPrayerStorageKey(goalId, dateStr));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PrayerKey[]) : [];
  } catch {
    return [];
  }
}

function writeCheckedPrayers(goalId: string, dateStr: string, keys: PrayerKey[]): void {
  try {
    window.localStorage.setItem(getTodayPrayerStorageKey(goalId, dateStr), JSON.stringify(keys));
  } catch {
    // ignore storage quota errors
  }
}

/* -------------------------------------------------------------------------- */
/* Main Interactive Visual Goal Card                                          */
/* -------------------------------------------------------------------------- */

export interface GoalVisualWidgetProps {
  goal: GoalSummary;
  busy?: boolean;
  todayDate?: string;
  timezone?: string;
  onQuickIncrement?: (goal: GoalSummary, delta: number, label?: string) => Promise<void> | void;
  onOpenGoal?: (goalId: string) => void;
}

export function GoalVisualWidget({
  goal,
  busy = false,
  todayDate,
  timezone = 'Asia/Tashkent',
  onQuickIncrement,
  onOpenGoal,
}: GoalVisualWidgetProps) {
  const theme = inferGoalVisualTheme(goal);
  const horizon = inferGoalHorizon(goal);
  const isDaily = horizon === 'daily';
  const monthsLabel = formatSelectedMonths(goal.planning_config?.selected_months);

  const displayValue = isDaily ? (goal.today_value ?? 0) : goal.current_value;
  const displayTarget = isDaily ? (goal.today_target ?? goal.target_value) : goal.target_value;
  const pct = clampProgress(
    isDaily
      ? (goal.today_progress_percent ??
          (displayTarget > 0 ? Math.round((displayValue / displayTarget) * 100) : 0))
      : goal.progress_percent,
  );
  const todayCompleted = isDaily
    ? (goal.today_completed ?? (displayTarget > 0 ? displayValue >= displayTarget : displayValue > 0))
    : pct >= 100;
  const showCumulativeTotal =
    isDaily && goal.target_value > displayTarget && goal.metric_mode !== 'measurement';

  const quickStep = goal.planning_config?.quick_step ?? (theme === 'water' ? 250 : 1);
  const effectiveToday = goal.today_date ?? todayDate ?? getLocalIsoDate(timezone);

  // Live clock tick for prayer countdown
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    if (theme !== 'prayer') return;
    const timer = window.setInterval(() => setNowTick(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [theme]);

  const hasServerNotes = Array.isArray(goal.today_check_in_notes);
  const serverPrayerKeys = useMemo(
    () => extractCheckedPrayersFromNotes(goal.today_check_in_notes),
    [goal.today_check_in_notes],
  );

  const [optimisticPrayers, setOptimisticPrayers] = useState<PrayerKey[]>(() =>
    theme === 'prayer' && !hasServerNotes ? readCheckedPrayers(goal.id, effectiveToday) : [],
  );

  // Clear local optimistic state whenever the date changes or server data refreshes
  useEffect(() => {
    if (theme !== 'prayer') return;
    if (hasServerNotes) {
      setOptimisticPrayers([]);
      writeCheckedPrayers(goal.id, effectiveToday, serverPrayerKeys);
    } else {
      setOptimisticPrayers(readCheckedPrayers(goal.id, effectiveToday));
    }
  }, [theme, goal.id, effectiveToday, hasServerNotes, serverPrayerKeys]);

  const checkedPrayers = useMemo(() => {
    if (!hasServerNotes) return optimisticPrayers;
    const merged = new Set<PrayerKey>([...serverPrayerKeys, ...optimisticPrayers]);
    return [...merged];
  }, [hasServerNotes, serverPrayerKeys, optimisticPrayers]);

  const prayerSchedule = useMemo(
    () =>
      theme === 'prayer'
        ? computeDailyPrayerSchedule({
            cityName: goal.planning_config?.prayer_city,
            now: new Date(nowTick),
          })
        : null,
    [theme, goal.planning_config?.prayer_city, nowTick],
  );

  async function handlePrayerTap(key: PrayerKey, label: string) {
    if (busy || checkedPrayers.includes(key)) return;
    hapticImpact('light');
    const next = [...new Set<PrayerKey>([...checkedPrayers, key])];
    setOptimisticPrayers(next);
    writeCheckedPrayers(goal.id, effectiveToday, next);
    if (onQuickIncrement) {
      await onQuickIncrement(goal, 1, `${label} namozi`);
    }
  }

  async function handleStepTap(delta: number) {
    if (busy || !onQuickIncrement) return;
    hapticImpact('light');
    await onQuickIncrement(goal, delta);
  }

  const horizonPill = `${GOAL_HORIZON_LABELS[horizon]}${monthsLabel ? ` · ${monthsLabel}` : ''}`;

  function renderProgressSubtitle(includeDeadline = false) {
    if (isDaily) {
      if (goal.metric_mode === 'habit') {
        return (
          <>
            {todayCompleted ? 'Bugun bajarildi ✓' : 'Bugun: 0 / 1'}
            {showCumulativeTotal
              ? ` · Jami: ${formatMetricValue(goal.current_value)} / ${formatMetricValue(goal.target_value)} ${goal.unit}`
              : ''}
          </>
        );
      }
      return (
        <>
          Bugun: {formatMetricValue(displayValue)} / {formatMetricValue(displayTarget)} {goal.unit}
          {showCumulativeTotal
            ? ` · Jami: ${formatMetricValue(goal.current_value)} / ${formatMetricValue(goal.target_value)}`
            : ''}
        </>
      );
    }
    return (
      <>
        {formatMetricValue(goal.current_value)} / {formatMetricValue(goal.target_value)} {goal.unit}
        {includeDeadline ? ` · ${formatCompactDeadline(goal.deadline_date)}` : ''}
      </>
    );
  }

  /* ---- 1. WATER BOTTLE TRACKER (SUV ICHISH) ---- */
  if (theme === 'water') {
    // Bottle interior: y=18..88 (height 70). Fill rises from y=88 upward!
    const fillHeight = Math.round((pct / 100) * 66);
    const fillY = 86 - fillHeight;
    const stepA = quickStep;
    const stepB = Math.round(quickStep * 2 * 100) / 100;

    return (
      <article className="goaly-visual-card goaly-visual-water">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="goaly-visual-pill water">{horizonPill}</span>
            <span className="goaly-visual-pct">
              {pct}%{isDaily && todayCompleted ? ' ✓' : ''}
            </span>
          </div>

          <button
            className="mt-1.5 block w-full text-left"
            onClick={() => onOpenGoal?.(goal.id)}
            type="button"
          >
            <h3 className="goaly-visual-title">{goal.title}</h3>
            <p className="goaly-visual-sub">{renderProgressSubtitle(false)}</p>
          </button>

          {onQuickIncrement && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {goal.metric_mode === 'habit' ? (
                <button
                  className="goaly-visual-action-btn water"
                  disabled={busy || (isDaily && todayCompleted)}
                  onClick={() => void handleStepTap(1)}
                  type="button"
                >
                  {busy ? '...' : isDaily && todayCompleted ? 'Bajarildi ✓' : 'Bugun ✓'}
                </button>
              ) : (
                <>
                  <button
                    className="goaly-visual-action-btn water"
                    disabled={busy}
                    onClick={() => void handleStepTap(stepA)}
                    type="button"
                  >
                    {busy ? '...' : `+${formatMetricValue(stepA)} ${goal.unit}`}
                  </button>
                  <button
                    className="goaly-visual-action-btn water-soft"
                    disabled={busy}
                    onClick={() => void handleStepTap(stepB)}
                    type="button"
                  >
                    +{formatMetricValue(stepB)} {goal.unit}
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div
          aria-label={`Suv idishi ${pct}% to‘lgan`}
          className="goaly-water-bottle-wrap"
          role="img"
        >
          <svg className="h-28 w-20" viewBox="0 0 68 100">
            {/* Bottle cap */}
            <rect fill="#0284c7" height="10" rx="3.5" width="22" x="23" y="3" />
            {/* Bottle neck */}
            <rect fill="#bae6fd" height="6" rx="2" width="16" x="26" y="11" />
            {/* Bottle body */}
            <rect
              fill="#e0f2fe"
              height="74"
              rx="15"
              stroke="#0284c7"
              strokeWidth="3"
              width="44"
              x="12"
              y="17"
            />
            {/* Rising water fill */}
            {fillHeight > 0 && (
              <rect
                className="goaly-water-fill-rect"
                fill="#38bdf8"
                height={Math.max(8, fillHeight)}
                rx="11"
                width="38"
                x="15"
                y={fillY}
              />
            )}
            {/* Measurement tick marks */}
            <line stroke="#0284c7" strokeLinecap="round" strokeOpacity="0.45" strokeWidth="1.6" x1="46" x2="52" y1="36" y2="36" />
            <line stroke="#0284c7" strokeLinecap="round" strokeOpacity="0.45" strokeWidth="1.6" x1="44" x2="52" y1="54" y2="54" />
            <line stroke="#0284c7" strokeLinecap="round" strokeOpacity="0.45" strokeWidth="1.6" x1="46" x2="52" y1="72" y2="72" />
            {/* Bubbles when water present */}
            {pct >= 15 && <circle cx="26" cy={Math.min(80, fillY + 14)} fill="#ffffff" fillOpacity="0.85" r="2.8" />}
            {pct >= 35 && <circle cx="38" cy={Math.min(76, fillY + 24)} fill="#ffffff" fillOpacity="0.8" r="2.1" />}
            {pct >= 60 && <circle cx="31" cy={Math.min(82, fillY + 34)} fill="#ffffff" fillOpacity="0.7" r="2.4" />}
          </svg>
        </div>
      </article>
    );
  }

  /* ---- 2. LIVE 5-TIME PRAYER TRACKER (NAMOZ O‘QISH) ---- */
  if (theme === 'prayer' && prayerSchedule) {
    const doneTodayCount = checkedPrayers.length;

    return (
      <article className="goaly-visual-card goaly-visual-prayer">
        <div className="flex w-full items-start justify-between gap-3">
          <button
            className="min-w-0 flex-1 text-left"
            onClick={() => onOpenGoal?.(goal.id)}
            type="button"
          >
            <span className="goaly-prayer-eyebrow">
              NAVBATDAGI NAMOZ · {prayerSchedule.city.name.toUpperCase()}
            </span>
            <h3 className="goaly-prayer-next">
              {prayerSchedule.nextPrayer.label} · {prayerSchedule.nextPrayer.time}
            </h3>
            <p className="goaly-prayer-countdown">
              {prayerSchedule.nextIsTomorrow ? 'Ertaga · ' : ''}
              {prayerSchedule.countdownLabel} · Bugun {doneTodayCount}/5 o‘qildi
            </p>
          </button>

          <div className="goaly-prayer-moon-badge" aria-hidden="true">
            <svg className="size-7" viewBox="0 0 24 24">
              <path
                d="M15 4a8 8 0 1 0 5 14.2A7 7 0 0 1 15 4Z"
                fill="currentColor"
              />
            </svg>
          </div>
        </div>

        <div className="goaly-prayer-slots" role="group" aria-label="5 vaqt namoz belgilash">
          {prayerSchedule.prayers.map((slot) => {
            const done = checkedPrayers.includes(slot.key);
            const isNext = !done && slot.key === prayerSchedule.nextPrayer.key && !prayerSchedule.nextIsTomorrow;
            return (
              <button
                aria-pressed={done}
                className={`goaly-prayer-slot ${done ? 'done' : ''} ${isNext ? 'next' : ''}`}
                disabled={busy || done}
                key={slot.key}
                onClick={() => void handlePrayerTap(slot.key, slot.label)}
                type="button"
              >
                <span className="goaly-prayer-slot-name">
                  {done ? '✓ ' : ''}
                  {slot.label}
                </span>
                <span className="goaly-prayer-slot-time">{slot.time}</span>
              </button>
            );
          })}
        </div>
      </article>
    );
  }

  /* ---- 3. GROWING MONEY STACK TRACKER (PUL YIG‘ISH) ---- */
  if (theme === 'savings') {
    const filledLayers = Math.max(1, Math.min(6, Math.round((pct / 100) * 6)));
    return (
      <article className="goaly-visual-card goaly-visual-savings">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="goaly-visual-pill warm">{horizonPill}</span>
            <span className="goaly-visual-pct">{pct}%</span>
          </div>

          <button
            className="mt-1.5 block w-full text-left"
            onClick={() => onOpenGoal?.(goal.id)}
            type="button"
          >
            <h3 className="goaly-visual-title">{goal.title}</h3>
            <p className="goaly-visual-sub">{renderProgressSubtitle(false)}</p>
          </button>

          {onQuickIncrement && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                className="goaly-visual-action-btn savings"
                disabled={busy || (isDaily && goal.metric_mode === 'habit' && todayCompleted)}
                onClick={() => void handleStepTap(goal.metric_mode === 'habit' ? 1 : quickStep)}
                type="button"
              >
                {busy
                  ? '...'
                  : goal.metric_mode === 'habit'
                    ? isDaily && todayCompleted
                      ? 'Bajarildi ✓'
                      : 'Bugun ✓'
                    : `+${formatMetricValue(quickStep)} ${goal.unit}`}
              </button>
            </div>
          )}
        </div>

        {/* Stacking growing banknotes & coins SVG */}
        <div aria-label={`Jamg‘arma ${pct}% to‘plandi`} className="shrink-0" role="img">
          <svg className="h-24 w-24" viewBox="0 0 88 88">
            {[0, 1, 2, 3, 4, 5].map((layer) => {
              const active = layer < filledLayers;
              const y = 68 - layer * 10;
              const colors = ['#16a361', '#22c55e', '#f59e0b', '#f4511e', '#5b3fe0', '#7c63f2'];
              return (
                <g key={layer} opacity={active ? 1 : 0.18}>
                  <rect
                    fill={colors[layer]}
                    height="9"
                    rx="4.5"
                    width={62 - layer * 3}
                    x={13 + layer * 1.5}
                    y={y}
                  />
                  {active && (
                    <circle cx="44" cy={y + 4.5} fill="#ffffff" fillOpacity="0.85" r="2" />
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </article>
    );
  }

  /* ---- 4. OPEN BOOK & FILLING PAGES TRACKER (KITOB O‘QISH) ---- */
  if (theme === 'book') {
    const filledLines = Math.max(1, Math.min(8, Math.round((pct / 100) * 8)));
    return (
      <article className="goaly-visual-card goaly-visual-book">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="goaly-visual-pill lilac">{horizonPill}</span>
            <span className="goaly-visual-pct">{pct}%</span>
          </div>

          <button
            className="mt-1.5 block w-full text-left"
            onClick={() => onOpenGoal?.(goal.id)}
            type="button"
          >
            <h3 className="goaly-visual-title">{goal.title}</h3>
            <p className="goaly-visual-sub">{renderProgressSubtitle(true)}</p>
          </button>

          {onQuickIncrement && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                className="goaly-visual-action-btn violet"
                disabled={busy || (isDaily && goal.metric_mode === 'habit' && todayCompleted)}
                onClick={() => void handleStepTap(goal.metric_mode === 'habit' ? 1 : quickStep)}
                type="button"
              >
                {busy
                  ? '...'
                  : goal.metric_mode === 'habit'
                    ? isDaily && todayCompleted
                      ? 'Bajarildi ✓'
                      : 'Bugun ✓'
                    : `+${formatMetricValue(quickStep)} ${goal.unit}`}
              </button>
            </div>
          )}
        </div>

        {/* Illustrated open book with filling pages */}
        <div aria-label={`Kitob ${pct}% o‘qildi`} className="shrink-0" role="img">
          <svg className="h-24 w-24" viewBox="0 0 88 84">
            {/* Cover shadow */}
            <rect fill="#5b3fe0" height="58" rx="8" width="76" x="6" y="16" />
            {/* Left page */}
            <rect fill="#ffffff" height="52" rx="5" width="33" x="10" y="16" />
            {/* Right page */}
            <rect fill="#f8f7ff" height="52" rx="5" width="33" x="45" y="16" />
            {/* Bookmark ribbon */}
            <path d="M55 16v22l4-3.5 4 3.5V16Z" fill="#f4511e" />
            {/* Filling reading lines across both pages */}
            {[0, 1, 2, 3].map((i) => (
              <rect
                fill={i < filledLines ? '#5b3fe0' : '#e4f1fd'}
                height="4"
                key={`l-${i}`}
                rx="2"
                width="22"
                x="15.5"
                y={25 + i * 10}
              />
            ))}
            {[4, 5, 6, 7].map((i) => (
              <rect
                fill={i < filledLines ? '#16a361' : '#e4f1fd'}
                height="4"
                key={`r-${i}`}
                rx="2"
                width="22"
                x="50.5"
                y={25 + (i - 4) * 10}
              />
            ))}
          </svg>
        </div>
      </article>
    );
  }

  /* ---- 5. ULTIMATE VISION SUMMIT CLIMB (OLIY MAQSAD) ---- */
  if (theme === 'vision' || horizon === 'ultimate') {
    const flagX = 18 + Math.round((pct / 100) * 30);
    const flagY = 66 - Math.round((pct / 100) * 44);
    return (
      <article className="goaly-visual-card goaly-visual-vision">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="goaly-visual-pill warm">{horizonPill}</span>
            <span className="goaly-visual-pct">{pct}%</span>
          </div>

          <button
            className="mt-1.5 block w-full text-left"
            onClick={() => onOpenGoal?.(goal.id)}
            type="button"
          >
            <h3 className="goaly-visual-title">{goal.title}</h3>
            <p className="goaly-visual-sub">
              {formatMetricValue(goal.current_value)} / {formatMetricValue(goal.target_value)}{' '}
              {goal.unit} · {formatCompactDeadline(goal.deadline_date)}
            </p>
          </button>

          {onQuickIncrement && (
            <div className="mt-3">
              <button
                className="goaly-visual-action-btn violet"
                disabled={busy}
                onClick={() => void handleStepTap(quickStep)}
                type="button"
              >
                {busy ? '...' : `+${formatMetricValue(quickStep)} ${goal.unit}`}
              </button>
            </div>
          )}
        </div>

        <div aria-label={`Cho‘qqi sari ${pct}%`} className="shrink-0" role="img">
          <svg className="h-24 w-24" viewBox="0 0 88 84">
            <polygon fill="#5b3fe0" points="8,74 48,18 82,74" />
            <polygon fill="#ffffff" points="48,18 39,31 48,28 57,31" />
            <circle cx={flagX} cy={flagY} fill="#ffcb8a" r="5" />
            <path d={`M${flagX} ${flagY}v-12l10 4-10 4`} fill="#f4511e" stroke="#f4511e" strokeWidth="1.5" />
          </svg>
        </div>
      </article>
    );
  }

  /* ---- 6. GENERIC RICH VISUAL TRACKER (RUNNING, FITNESS, LANGUAGE, CODING, FAMILY, HABIT) ---- */
  return (
    <article className="goaly-visual-card goaly-visual-default">
      <div className="flex w-full items-center gap-3.5">
        <div className="goaly-visual-icon-box">
          <VisualThemeMiniIcon className="size-10" theme={theme} />
        </div>
        <button
          className="min-w-0 flex-1 text-left"
          onClick={() => onOpenGoal?.(goal.id)}
          type="button"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="goaly-visual-pill neutral">{horizonPill}</span>
          </div>
          <h3 className="goaly-visual-title mt-1">{goal.title}</h3>
          <p className="goaly-visual-sub">{renderProgressSubtitle(true)}</p>
        </button>
        <span className="goaly-visual-pct-big">
          {pct}%{isDaily && todayCompleted ? ' ✓' : ''}
        </span>
      </div>

      <div className="mt-3 flex items-center gap-3">
        <div
          aria-label={`${goal.title} jarayoni`}
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={pct}
          className="goaly-progress-track flex-1"
          role="progressbar"
        >
          <div
            className={`goaly-progress-fill ${isDaily && todayCompleted ? 'cyan' : 'purple'}`}
            style={{ ['--progress' as string]: `${pct}%` }}
          />
        </div>
        {onQuickIncrement && (
          <button
            className="goaly-visual-action-btn violet"
            disabled={busy || (isDaily && goal.metric_mode === 'habit' && todayCompleted)}
            onClick={() => void handleStepTap(goal.metric_mode === 'habit' ? 1 : quickStep)}
            type="button"
          >
            {busy
              ? '...'
              : goal.metric_mode === 'habit'
                ? isDaily && todayCompleted
                  ? 'Bajarildi ✓'
                  : 'Bugun ✓'
                : `+${formatMetricValue(quickStep)}`}
          </button>
        )}
      </div>
    </article>
  );
}
