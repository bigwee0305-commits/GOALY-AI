import {
  createModeScopedCheckInSchema,
  type CheckInStatus,
  type CreateCheckInInput,
  type DailyStatsPoint,
  type GoalPriority,
  type GoalSummary,
  type GoalType,
  type PaceStatus,
  type StatsOverviewResponse,
  type TaskRecurrenceType,
  type TodayTaskItem,
  type TodayTasksResponse,
} from '@goaly/shared';
import { clampProgress } from '../components/ui.js';
import { getTodayTaskState, type TodayTaskState } from './tasks-model.js';

export type HomeViewState = 'loading' | 'error' | 'ready';

export interface HomeDashboardData {
  todayTasks: TodayTasksResponse;
  goals: GoalSummary[];
  stats: StatsOverviewResponse;
}

export interface DailyProgressSummary {
  completed: number;
  total: number;
  remaining: number;
  percent: number;
  allDone: boolean;
}

export interface WeeklyOverviewDay {
  date: string;
  weekdayShort: string;
  dayNumber: number;
  completed: number;
  partial: number;
  skipped: number;
  total: number;
  isToday: boolean;
}

export interface WeeklyOverviewSummary {
  days: WeeklyOverviewDay[];
  maximum: number;
  activeDays: number;
  totalCompleted: number;
  totalPartial: number;
  totalSkipped: number;
  totalActions: number;
}

export type CategoryAccent = 'orange' | 'purple' | 'cyan' | 'blue';

export interface CategoryProgressItem {
  goalType: GoalType;
  label: string;
  accent: CategoryAccent;
  percent: number;
  goalCount: number;
}

export interface HeroRingMetrics {
  overallPercent: number;
  todayPercent: number;
  weeklyPercent: number;
}

export interface QuickCompleteResult {
  ok: true;
  data: CreateCheckInInput;
}

export interface QuickCompleteError {
  ok: false;
  message: string;
}

export type BuiltCheckInPayload = QuickCompleteResult | QuickCompleteError;

const UZ_WEEKDAYS_LONG = [
  'Yakshanba',
  'Dushanba',
  'Seshanba',
  'Chorshanba',
  'Payshanba',
  'Juma',
  'Shanba',
] as const;

const UZ_WEEKDAYS_SHORT = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'] as const;

const UZ_MONTHS_LONG = [
  'yanvar',
  'fevral',
  'mart',
  'aprel',
  'may',
  'iyun',
  'iyul',
  'avgust',
  'sentabr',
  'oktabr',
  'noyabr',
  'dekabr',
] as const;

const UZ_MONTHS_SHORT = [
  'yan',
  'fev',
  'mar',
  'apr',
  'may',
  'iyn',
  'iyl',
  'avg',
  'sen',
  'okt',
  'noy',
  'dek',
] as const;

export const GOAL_TYPE_LABELS: Record<GoalType, string> = {
  savings: 'Jamg‘arma',
  reading: 'O‘qish',
  weight: 'Vazn',
  language: 'Til',
  running: 'Yugurish',
  business: 'Biznes',
  custom: 'Boshqa',
};

export const GOAL_TYPE_ACCENTS: Record<GoalType, CategoryAccent> = {
  weight: 'orange',
  savings: 'orange',
  reading: 'purple',
  language: 'purple',
  running: 'cyan',
  business: 'blue',
  custom: 'blue',
};

export const PACE_STATUS_LABELS: Record<PaceStatus, string> = {
  ahead: 'Rejadan oldinda',
  on_track: 'Reja bo‘yicha',
  behind: 'Rejadan ortda',
};

export const RECURRENCE_LABELS: Record<TaskRecurrenceType, string> = {
  daily: 'Kunlik',
  weekly: 'Haftalik',
  once: 'Bir martalik',
};

const PRIORITY_WEIGHT: Record<GoalPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

function parseIsoDateUtc(isoDate: string): { year: number; month: number; day: number; utcDate: Date } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== month - 1 ||
    utcDate.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day, utcDate };
}

export function getHomeViewState(
  loading: boolean,
  error: string,
  data: HomeDashboardData | null,
): HomeViewState {
  if (loading && !data) return 'loading';
  if (error && !data) return 'error';
  return data ? 'ready' : 'loading';
}

export function getLocalHour(timezone: string, now: Date = new Date()): number {
  try {
    const formatted = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(now);
    const parsed = Number.parseInt(formatted, 10);
    if (Number.isFinite(parsed)) return ((parsed % 24) + 24) % 24;
  } catch {
    // Fall back to runtime local hour when timezone is invalid or unsupported.
  }
  return now.getHours();
}

export function getTimeGreeting(timezone: string, now: Date = new Date()): string {
  const hour = getLocalHour(timezone, now);
  if (hour >= 5 && hour < 12) return 'Xayrli tong';
  if (hour >= 12 && hour < 18) return 'Xayrli kun';
  if (hour >= 18 && hour < 22) return 'Xayrli kech';
  return 'Xayrli tun';
}

export function getLocalIsoDate(timezone: string, now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const year = parts.find((part) => part.type === 'year')?.value;
    const month = parts.find((part) => part.type === 'month')?.value;
    const day = parts.find((part) => part.type === 'day')?.value;
    if (year && month && day) return `${year}-${month}-${day}`;
  } catch {
    // Fall back to UTC ISO date below.
  }
  return now.toISOString().slice(0, 10);
}

export function formatUzbekDate(isoDate: string): string {
  const parsed = parseIsoDateUtc(isoDate);
  if (!parsed) return isoDate;
  const weekday = UZ_WEEKDAYS_LONG[parsed.utcDate.getUTCDay()] ?? '';
  const month = UZ_MONTHS_LONG[parsed.month - 1] ?? '';
  return `${weekday}, ${parsed.day}-${month} ${parsed.year}`;
}

export function formatCompactDeadline(isoDate: string): string {
  const parsed = parseIsoDateUtc(isoDate);
  if (!parsed) return isoDate;
  const month = UZ_MONTHS_SHORT[parsed.month - 1] ?? '';
  return `${parsed.day}-${month} ${parsed.year}`;
}

export function formatDaysRemaining(daysRemaining: number): string {
  if (!Number.isFinite(daysRemaining)) return '—';
  const rounded = Math.trunc(daysRemaining);
  if (rounded < 0) return `${Math.abs(rounded)} kun kechikdi`;
  if (rounded === 0) return 'Muddat bugun';
  if (rounded === 1) return '1 kun qoldi';
  return `${rounded} kun qoldi`;
}

export function formatMetricValue(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat('uz-UZ', { maximumFractionDigits: 2 }).format(value);
}

export function computeDailyProgress(
  todayTasks: TodayTasksResponse,
  stats?: StatsOverviewResponse,
): DailyProgressSummary {
  const total = Math.max(0, todayTasks.summary.total);
  const completed = Math.max(0, Math.min(total, todayTasks.summary.completed));
  const remaining = Math.max(0, todayTasks.summary.remaining);

  if (total > 0) {
    const percent = clampProgress((completed / total) * 100);
    return {
      completed,
      total,
      remaining,
      percent,
      allDone: completed >= total,
    };
  }

  if (stats && stats.today.total > 0) {
    const statsTotal = Math.max(0, stats.today.total);
    const statsCompleted = Math.max(0, Math.min(statsTotal, stats.today.completed));
    return {
      completed: statsCompleted,
      total: statsTotal,
      remaining: Math.max(0, statsTotal - statsCompleted),
      percent: clampProgress(stats.today.completion_rate),
      allDone: statsCompleted >= statsTotal,
    };
  }

  return {
    completed: 0,
    total: 0,
    remaining: 0,
    percent: 0,
    allDone: false,
  };
}

export function selectActiveGoals(goals: readonly GoalSummary[]): GoalSummary[] {
  return goals
    .filter((goal) => goal.status === 'active')
    .sort((a, b) => {
      if (a.days_remaining !== b.days_remaining) return a.days_remaining - b.days_remaining;
      const priorityDiff = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
      if (priorityDiff !== 0) return priorityDiff;
      return a.progress_percent - b.progress_percent;
    });
}

export function buildCategoryProgress(goals: readonly GoalSummary[]): CategoryProgressItem[] {
  const activeGoals = goals.filter((goal) => goal.status === 'active');
  const source = activeGoals.length > 0 ? activeGoals : goals.filter((goal) => goal.status !== 'archived');
  if (source.length === 0) return [];

  const buckets = new Map<GoalType, { sum: number; count: number }>();
  for (const goal of source) {
    const entry = buckets.get(goal.goal_type) ?? { sum: 0, count: 0 };
    entry.sum += clampProgress(goal.progress_percent);
    entry.count += 1;
    buckets.set(goal.goal_type, entry);
  }

  return Array.from(buckets.entries())
    .map(([goalType, { sum, count }]) => ({
      goalType,
      label: GOAL_TYPE_LABELS[goalType],
      accent: GOAL_TYPE_ACCENTS[goalType],
      percent: clampProgress(sum / count),
      goalCount: count,
    }))
    .sort((a, b) => b.percent - a.percent || b.goalCount - a.goalCount || a.label.localeCompare(b.label));
}

export function computeHeroRings(
  activeGoals: readonly GoalSummary[],
  daily: DailyProgressSummary,
  weekly: WeeklyOverviewSummary,
): HeroRingMetrics {
  const overallPercent =
    activeGoals.length > 0
      ? clampProgress(
          activeGoals.reduce((sum, goal) => sum + clampProgress(goal.progress_percent), 0) /
            activeGoals.length,
        )
      : daily.percent;
  const todayPercent = clampProgress(daily.percent);
  const weeklyPercent =
    weekly.days.length > 0
      ? clampProgress((weekly.activeDays / weekly.days.length) * 100)
      : 0;

  return {
    overallPercent,
    todayPercent,
    weeklyPercent,
  };
}

export function buildWeeklyOverview(
  dailySeries: readonly DailyStatsPoint[],
  todayIsoDate: string,
): WeeklyOverviewSummary {
  const recent = dailySeries.slice(-7);
  const days: WeeklyOverviewDay[] = recent.map((point) => {
    const parsed = parseIsoDateUtc(point.date);
    const weekdayShort = parsed ? (UZ_WEEKDAYS_SHORT[parsed.utcDate.getUTCDay()] ?? '—') : '—';
    const dayNumber = parsed ? parsed.day : 0;
    const completed = Math.max(0, point.completed_tasks);
    const partial = Math.max(0, point.partial_tasks);
    const skipped = Math.max(0, point.skipped_tasks);
    return {
      date: point.date,
      weekdayShort,
      dayNumber,
      completed,
      partial,
      skipped,
      total: completed + partial + skipped,
      isToday: point.date === todayIsoDate,
    };
  });

  const maximum = Math.max(1, ...days.map((day) => day.total));
  const totalCompleted = days.reduce((sum, day) => sum + day.completed, 0);
  const totalPartial = days.reduce((sum, day) => sum + day.partial, 0);
  const totalSkipped = days.reduce((sum, day) => sum + day.skipped, 0);
  const activeDays = days.filter((day) => day.completed + day.partial > 0).length;

  return {
    days,
    maximum,
    activeDays,
    totalCompleted,
    totalPartial,
    totalSkipped,
    totalActions: totalCompleted + totalPartial + totalSkipped,
  };
}

export function getRemainingTaskAmount(task: TodayTaskItem): number | null {
  if (task.progress_mode !== 'cumulative' || task.target_amount === null) return null;
  const remaining = Math.round((task.target_amount - task.today_total_delta) * 100) / 100;
  return remaining > 0 ? remaining : 0;
}

export function canOneTapCompleteTask(task: TodayTaskItem): boolean {
  const state: TodayTaskState = getTodayTaskState(task);
  if (state === 'completed') return false;
  if (task.progress_mode === 'habit') return true;
  if (task.progress_mode === 'cumulative') {
    const remaining = getRemainingTaskAmount(task);
    return remaining !== null && remaining > 0;
  }
  return false;
}

export function createIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function buildTaskCheckInPayload(options: {
  task: TodayTaskItem;
  status: CheckInStatus;
  occurredOn: string;
  rawValue?: string;
  idempotencyKey?: string;
}): BuiltCheckInPayload {
  const { task, status, occurredOn } = options;
  const idempotencyKey = options.idempotencyKey ?? createIdempotencyKey();

  let valueDelta: number | null = null;
  let recordedValue: number | null = null;

  if (status !== 'skipped') {
    if (task.progress_mode === 'cumulative') {
      if (options.rawValue !== undefined) {
        const trimmed = options.rawValue.trim();
        valueDelta = trimmed ? Number(trimmed) : null;
      } else {
        const remaining = getRemainingTaskAmount(task);
        valueDelta = remaining && remaining > 0 ? remaining : null;
      }
    } else if (task.progress_mode === 'measurement') {
      const trimmed = options.rawValue?.trim() ?? '';
      recordedValue = trimmed ? Number(trimmed) : null;
    }
  }

  const candidate = {
    task_id: task.id,
    status,
    value_delta: valueDelta,
    recorded_value: recordedValue,
    note: null,
    occurred_on: occurredOn,
    idempotency_key: idempotencyKey,
  } satisfies CreateCheckInInput;

  const parsed = createModeScopedCheckInSchema(task.progress_mode).safeParse(candidate);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues.map((issue) => issue.message).join(' '),
    };
  }

  return { ok: true, data: parsed.data };
}

export function getStreakBadgeLabel(currentDays: number): {
  label: string;
  tone: 'success' | 'accent' | 'neutral';
} {
  if (currentDays >= 7) return { label: 'Barqaror ritm', tone: 'success' };
  if (currentDays >= 1) return { label: 'Davom etmoqda', tone: 'accent' };
  return { label: 'Boshlashga tayyor', tone: 'neutral' };
}
