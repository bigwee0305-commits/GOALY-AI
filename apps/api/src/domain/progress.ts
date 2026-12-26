import type {
  CheckIn,
  CheckInStatus,
  Goal,
  GoalMetrics,
  Milestone,
  PaceStatus,
  PlanningConfig,
  Task,
} from '@goaly/shared';
import type { D1Row } from '../db/d1.js';
import { addDays, diffDays } from './timezone.js';

const DAY_STATUS_PRIORITY: Record<CheckInStatus, number> = {
  skipped: 1,
  partial: 2,
  done: 3,
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function toPublicGoal(row: D1Row): Goal {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    title: String(row.title),
    description: row.description == null ? null : String(row.description),
    goal_type: String(row.goal_type) as Goal['goal_type'],
    metric_mode: String(row.metric_mode) as Goal['metric_mode'],
    metric_direction: String(row.metric_direction) as Goal['metric_direction'],
    status: String(row.status) as Goal['status'],
    priority: String(row.priority) as Goal['priority'],
    unit: String(row.unit),
    start_value: round2(Number(row.start_value ?? 0)),
    target_value: round2(Number(row.target_value ?? 0)),
    current_value: round2(Number(row.current_value ?? 0)),
    start_date: String(row.start_date),
    deadline_date: String(row.deadline_date),
    planning_mode: String(row.planning_mode) as Goal['planning_mode'],
    planning_config: (row.planning_config && typeof row.planning_config === 'object'
      ? row.planning_config
      : {}) as PlanningConfig,
    completed_at: row.completed_at == null ? null : String(row.completed_at),
    deleted_at: row.deleted_at == null ? null : String(row.deleted_at),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function toPublicMilestone(row: D1Row): Milestone {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    goal_id: String(row.goal_id),
    title: String(row.title),
    sort_order: Number(row.sort_order ?? 0),
    target_value: row.target_value == null ? null : round2(Number(row.target_value)),
    target_date: row.target_date == null ? null : String(row.target_date),
    status: String(row.status) as Milestone['status'],
    completed_at: row.completed_at == null ? null : String(row.completed_at),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function toPublicTask(row: D1Row): Task {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    goal_id: String(row.goal_id),
    milestone_id: row.milestone_id == null ? null : String(row.milestone_id),
    title: String(row.title),
    recurrence_type: String(row.recurrence_type) as Task['recurrence_type'],
    scheduled_weekdays: Array.isArray(row.scheduled_weekdays)
      ? (row.scheduled_weekdays as number[])
      : null,
    weekly_target_count:
      row.weekly_target_count == null ? null : Number(row.weekly_target_count),
    due_date: row.due_date == null ? null : String(row.due_date),
    target_amount: row.target_amount == null ? null : round2(Number(row.target_amount)),
    unit: row.unit == null ? null : String(row.unit),
    progress_mode: String(row.progress_mode) as Task['progress_mode'],
    status: String(row.status) as Task['status'],
    sort_order: Number(row.sort_order ?? 0),
    deleted_at: row.deleted_at == null ? null : String(row.deleted_at),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function toPublicCheckIn(row: D1Row): CheckIn {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    goal_id: String(row.goal_id),
    task_id: row.task_id == null ? null : String(row.task_id),
    task_title_snapshot:
      row.task_title_snapshot == null ? null : String(row.task_title_snapshot),
    entry_type: String(row.entry_type) as CheckIn['entry_type'],
    occurred_on: String(row.occurred_on),
    status: String(row.status) as CheckIn['status'],
    value_delta: row.value_delta == null ? null : round2(Number(row.value_delta)),
    recorded_value: row.recorded_value == null ? null : round2(Number(row.recorded_value)),
    note: row.note == null ? null : String(row.note),
    idempotency_key: String(row.idempotency_key),
    voided_at: row.voided_at == null ? null : String(row.voided_at),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function deriveCurrentValue(goal: Goal, checkIns: readonly CheckIn[]): number {
  const active = checkIns.filter((item) => item.voided_at === null);

  if (goal.metric_mode === 'cumulative') {
    const sum = active
      .filter((c) => c.entry_type === 'cumulative' && (c.status === 'done' || c.status === 'partial'))
      .reduce((acc, c) => acc + Number(c.value_delta ?? 0), 0);
    return round2(goal.metric_direction === 'decrease' ? goal.start_value - sum : goal.start_value + sum);
  }

  if (goal.metric_mode === 'measurement') {
    const latest = active
      .filter((c) => c.entry_type === 'measurement' && c.status === 'done' && c.recorded_value !== null)
      .sort((a, b) => {
        if (a.occurred_on !== b.occurred_on) return a.occurred_on > b.occurred_on ? -1 : 1;
        if (a.created_at !== b.created_at) return a.created_at > b.created_at ? -1 : 1;
        return a.id > b.id ? -1 : a.id < b.id ? 1 : 0;
      })[0];
    return latest?.recorded_value != null ? round2(latest.recorded_value) : goal.start_value;
  }

  const distinctDays = new Set(
    active
      .filter((c) => c.entry_type === 'habit' && (c.status === 'done' || c.status === 'partial'))
      .map((c) => c.occurred_on),
  );
  return distinctDays.size;
}

export interface StreakSummary {
  current_days: number;
  longest_days: number;
  done_days: number;
  partial_days: number;
}

export function computeStreak(checkIns: readonly CheckIn[], asOfDate: string): StreakSummary {
  const active = checkIns.filter((item) => item.voided_at === null);
  const byDate = new Map<string, CheckInStatus>();

  for (const item of active) {
    const prev = byDate.get(item.occurred_on);
    if (!prev || DAY_STATUS_PRIORITY[item.status] > DAY_STATUS_PRIORITY[prev]) {
      byDate.set(item.occurred_on, item.status);
    }
  }

  let doneDays = 0;
  let partialDays = 0;
  const streakDates: string[] = [];

  for (const [date, status] of byDate.entries()) {
    if (status === 'done') {
      doneDays += 1;
      streakDates.push(date);
    } else if (status === 'partial') {
      partialDays += 1;
      streakDates.push(date);
    }
  }

  streakDates.sort();

  let longestDays = 0;
  let running = 0;
  let prevDate: string | null = null;
  for (const date of streakDates) {
    running = prevDate !== null && diffDays(prevDate, date) === 1 ? running + 1 : 1;
    if (running > longestDays) longestDays = running;
    prevDate = date;
  }

  let currentDays = 0;
  const eligible = streakDates.filter((d) => d <= asOfDate);
  if (eligible.length > 0) {
    const latest = eligible[eligible.length - 1]!;
    const yesterday = addDays(asOfDate, -1);
    if (latest === asOfDate || latest === yesterday) {
      currentDays = 1;
      for (let i = eligible.length - 2; i >= 0; i -= 1) {
        if (diffDays(eligible[i]!, eligible[i + 1]!) === 1) {
          currentDays += 1;
        } else {
          break;
        }
      }
    }
  }

  return {
    current_days: currentDays,
    longest_days: longestDays,
    done_days: doneDays,
    partial_days: partialDays,
  };
}

export function isGoalTargetReached(goal: Goal, currentValue = goal.current_value): boolean {
  if (goal.metric_direction === 'increase') return currentValue >= goal.target_value;
  if (goal.metric_direction === 'decrease') return currentValue <= goal.target_value;
  return false;
}

const MULTI_DAY_DAILY_TEMPLATE_IDS = new Set([
  'namaz-5',
  'quran-pages',
  'istigfor-100',
  'fruits-daily',
  'pushups-50',
  'pullups-20',
  'book-20p',
  'audiobook-30',
  'english-20-words',
  'arabic-daily',
  'save-daily-50k',
  'code-1h',
  'deep-work-2h',
  'pomodoro-4',
]);

export function resolveGoalDailyTarget(goal: Goal): number | null {
  const explicit = goal.planning_config?.daily_target;
  if (typeof explicit === 'number' && Number.isFinite(explicit) && explicit > 0) {
    return round2(explicit);
  }
  if (goal.planning_config?.horizon !== 'daily') {
    return null;
  }
  if (goal.metric_mode === 'habit') {
    return 1;
  }
  if (goal.metric_mode === 'cumulative') {
    const templateId = goal.planning_config?.template_id;
    if (templateId && MULTI_DAY_DAILY_TEMPLATE_IDS.has(templateId)) {
      const spanDays = Math.max(1, diffDays(goal.start_date, goal.deadline_date));
      if (spanDays >= 7 && goal.target_value >= spanDays) {
        return round2(goal.target_value / spanDays);
      }
      return round2(goal.target_value);
    }
    const span = Math.abs(goal.target_value - goal.start_value);
    return round2(span > 0 ? span : goal.target_value);
  }
  return round2(goal.target_value);
}

export interface GoalTodayProgress {
  today_date: string;
  today_value: number;
  today_target: number | null;
  today_progress_percent: number;
  today_completed: boolean;
  today_check_in_notes: string[];
}

export function computeGoalTodayProgress(
  goal: Goal,
  checkIns: readonly CheckIn[],
  asOfDate: string,
): GoalTodayProgress {
  const todayActive = checkIns.filter(
    (item) =>
      item.voided_at === null &&
      item.occurred_on === asOfDate &&
      (item.status === 'done' || item.status === 'partial'),
  );

  let todayValue = 0;
  if (goal.metric_mode === 'cumulative') {
    todayValue = round2(
      todayActive.reduce((sum, item) => sum + Number(item.value_delta ?? 0), 0),
    );
  } else if (goal.metric_mode === 'habit') {
    todayValue = todayActive.length > 0 ? 1 : 0;
  } else if (goal.metric_mode === 'measurement') {
    const latest = todayActive
      .filter((item) => item.status === 'done' && item.recorded_value !== null)
      .sort((a, b) => {
        if (a.created_at !== b.created_at) return a.created_at > b.created_at ? -1 : 1;
        return a.id > b.id ? -1 : a.id < b.id ? 1 : 0;
      })[0];
    todayValue = latest?.recorded_value != null ? round2(latest.recorded_value) : 0;
  }

  const todayTarget = resolveGoalDailyTarget(goal);
  const todayProgressPercent =
    todayTarget !== null && todayTarget > 0
      ? round2(clamp((todayValue / todayTarget) * 100, 0, 100))
      : 0;
  const todayCompleted =
    todayTarget !== null && todayTarget > 0 ? todayValue >= todayTarget : todayValue > 0;
  const todayCheckInNotes = todayActive
    .map((item) => item.note?.trim() ?? '')
    .filter((note) => note.length > 0);

  return {
    today_date: asOfDate,
    today_value: todayValue,
    today_target: todayTarget,
    today_progress_percent: todayProgressPercent,
    today_completed: todayCompleted,
    today_check_in_notes: todayCheckInNotes,
  };
}

export function computeGoalMetrics(params: {
  goal: Goal;
  checkIns?: readonly CheckIn[];
  asOfDate: string;
}): GoalMetrics & {
  current_value: number;
  target_value: number;
  goal_completed: boolean;
  streak: StreakSummary;
} {
  const { goal, checkIns = [], asOfDate } = params;
  const startValue = goal.start_value;
  const targetValue = goal.target_value;
  const currentValue = goal.current_value;

  const totalDays = Math.max(1, diffDays(goal.start_date, goal.deadline_date) + 1);
  const daysRemaining = Math.max(0, diffDays(asOfDate, goal.deadline_date));
  const streak = computeStreak(checkIns, asOfDate);

  let progressPercent = 0;
  let paceStatus: PaceStatus = 'on_track';
  let requiredDailyRate: number | null = null;
  let currentDailyRate: number | null = null;
  let inTargetBand: boolean | undefined;

  if (goal.metric_direction === 'maintain') {
    const tolerance =
      typeof goal.planning_config?.tolerance === 'number' ? goal.planning_config.tolerance : 1;
    const distance = Math.abs(currentValue - targetValue);
    inTargetBand = distance <= tolerance;
    if (inTargetBand) {
      progressPercent = 100;
      paceStatus = 'on_track';
    } else {
      const overshoot = distance - tolerance;
      const denom = Math.max(tolerance, 1);
      progressPercent = round2(clamp(100 - (overshoot / denom) * 50, 0, 100));
      paceStatus = 'behind';
    }
  } else {
    const span =
      goal.metric_direction === 'increase' ? targetValue - startValue : startValue - targetValue;
    const achieved =
      goal.metric_direction === 'increase' ? currentValue - startValue : startValue - currentValue;
    const remaining = Math.max(0, span - achieved);

    progressPercent = span > 0 ? round2(clamp((achieved / span) * 100, 0, 100)) : 0;

    if (asOfDate < goal.start_date) {
      paceStatus = progressPercent > 0 ? 'ahead' : 'on_track';
      currentDailyRate = 0;
    } else {
      const elapsedDays = clamp(diffDays(goal.start_date, asOfDate) + 1, 1, totalDays);
      const expectedPercent = (elapsedDays / totalDays) * 100;
      if (progressPercent >= 100) {
        paceStatus = daysRemaining > 0 ? 'ahead' : 'on_track';
      } else if (progressPercent >= expectedPercent + 5) {
        paceStatus = 'ahead';
      } else if (progressPercent + 5 < expectedPercent) {
        paceStatus = 'behind';
      } else {
        paceStatus = 'on_track';
      }
      currentDailyRate = round2(Math.max(0, achieved) / elapsedDays);
    }

    requiredDailyRate =
      remaining === 0
        ? 0
        : daysRemaining > 0
          ? round2(remaining / daysRemaining)
          : round2(remaining);
  }

  return {
    current_value: currentValue,
    target_value: targetValue,
    progress_percent: progressPercent,
    pace_status: paceStatus,
    days_remaining: daysRemaining,
    required_daily_rate: requiredDailyRate,
    current_daily_rate: currentDailyRate,
    streak_days: streak.current_days,
    streak,
    goal_completed: isGoalTargetReached(goal, currentValue),
    ...(inTargetBand !== undefined ? { in_target_band: inTargetBand } : {}),
  };
}
