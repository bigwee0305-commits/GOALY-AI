import type { Goal, MetricMode, PlanningConfig, TaskRecurrenceType } from '@goaly/shared';
import { addDays, countScheduledOccurrences, diffDays } from './timezone.js';

export interface PlannedMilestone {
  title: string;
  sort_order: number;
  target_value: number | null;
  target_date: string | null;
}

export interface PlannedTask {
  title: string;
  recurrence_type: TaskRecurrenceType;
  scheduled_weekdays: number[] | null;
  weekly_target_count: number | null;
  due_date: string | null;
  target_amount: number | null;
  unit: string | null;
  progress_mode: MetricMode;
  sort_order: number;
}

export interface GeneratedPlan {
  milestones: PlannedMilestone[];
  tasks: PlannedTask[];
  notices: string[];
}

export interface PlanGoalInput {
  title: string;
  goal_type: Goal['goal_type'];
  metric_mode: MetricMode;
  metric_direction: Goal['metric_direction'];
  unit: string;
  start_value: number;
  target_value: number;
  start_date: string;
  deadline_date: string;
  planning_config?: PlanningConfig;
}

export interface PlanningEngine {
  readonly mode: 'rule-based' | 'ai';
  generatePlan(goal: PlanGoalInput): GeneratedPlan;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function clampDate(isoDate: string, minDate: string, maxDate: string): string {
  if (isoDate < minDate) return minDate;
  if (isoDate > maxDate) return maxDate;
  return isoDate;
}

function buildPercentageMilestones(
  goal: PlanGoalInput,
  fractions: readonly number[] = [0.25, 0.5, 0.75, 1],
): PlannedMilestone[] {
  const totalDays = Math.max(1, diffDays(goal.start_date, goal.deadline_date) + 1);
  const selected = totalDays < 4 ? [1] : totalDays < 14 ? [0.5, 1] : fractions;
  const delta = goal.target_value - goal.start_value;

  return selected.map((ratio, idx) => {
    const offsetDays = Math.max(0, Math.round((totalDays - 1) * ratio));
    const targetDate = clampDate(
      addDays(goal.start_date, offsetDays),
      goal.start_date,
      goal.deadline_date,
    );
    const rawValue = goal.start_value + delta * ratio;
    const targetValue =
      goal.metric_mode === 'habit' ? Math.max(1, Math.round(rawValue)) : round2(rawValue);
    return {
      title: `${Math.round(ratio * 100)}% bosqich — ${targetValue} ${goal.unit}`,
      sort_order: idx,
      target_value: targetValue,
      target_date: targetDate,
    };
  });
}

function resolveScheduleConfig(
  config: PlanningConfig = {},
  defaultWeekdays: readonly number[] | null = null,
  defaultDaysPerWeek: number | null = null,
): {
  recurrence_type: TaskRecurrenceType;
  scheduled_weekdays: number[] | null;
  weekly_target_count: number | null;
} {
  const preferred =
    Array.isArray(config.preferred_weekdays) && config.preferred_weekdays.length > 0
      ? [...config.preferred_weekdays]
      : null;
  const daysPerWeek =
    typeof config.days_per_week === 'number'
      ? config.days_per_week
      : preferred
        ? preferred.length
        : defaultDaysPerWeek;

  if (preferred) {
    return {
      recurrence_type: 'weekly',
      scheduled_weekdays: preferred,
      weekly_target_count: preferred.length,
    };
  }
  if (daysPerWeek !== null && daysPerWeek < 7) {
    return {
      recurrence_type: 'weekly',
      scheduled_weekdays:
        defaultWeekdays && defaultWeekdays.length === daysPerWeek ? [...defaultWeekdays] : null,
      weekly_target_count: daysPerWeek,
    };
  }
  return {
    recurrence_type: 'daily',
    scheduled_weekdays: null,
    weekly_target_count: null,
  };
}

function estimateSessions(
  goal: PlanGoalInput,
  schedule: ReturnType<typeof resolveScheduleConfig>,
): number {
  const totalDays = Math.max(1, diffDays(goal.start_date, goal.deadline_date) + 1);
  if (schedule.recurrence_type === 'daily') return totalDays;
  if (schedule.scheduled_weekdays) {
    return Math.max(
      1,
      countScheduledOccurrences(goal.start_date, goal.deadline_date, schedule.scheduled_weekdays),
    );
  }
  return Math.max(1, Math.ceil((totalDays / 7) * (schedule.weekly_target_count ?? 3)));
}

export function generateRuleBasedPlan(goal: PlanGoalInput): GeneratedPlan {
  const config = goal.planning_config ?? {};
  const totalDays = Math.max(1, diffDays(goal.start_date, goal.deadline_date) + 1);
  const absDelta = Math.abs(goal.target_value - goal.start_value);
  const notices: string[] = [];

  let milestones: PlannedMilestone[] | null =
    config.initial_milestones && config.initial_milestones.length > 0
      ? config.initial_milestones.map((item, idx) => ({
          title: item.title,
          sort_order: idx,
          target_value: item.target_value ?? null,
          target_date: item.target_date
            ? clampDate(item.target_date, goal.start_date, goal.deadline_date)
            : null,
        }))
      : null;

  let tasks: PlannedTask[] | null =
    config.initial_tasks && config.initial_tasks.length > 0
      ? config.initial_tasks.map((item, idx) => ({
          title: item.title,
          recurrence_type: 'once',
          scheduled_weekdays: null,
          weekly_target_count: null,
          due_date: item.due_date
            ? clampDate(item.due_date, goal.start_date, goal.deadline_date)
            : goal.deadline_date,
          target_amount: item.target_amount ?? null,
          unit: item.target_amount != null ? goal.unit : null,
          progress_mode: goal.metric_mode,
          sort_order: idx,
        }))
      : null;

  switch (goal.goal_type) {
    case 'savings': {
      const cadence = config.cadence ?? (totalDays >= 28 ? 'weekly' : 'daily');
      const schedule =
        cadence === 'weekly'
          ? resolveScheduleConfig(config, [5], config.days_per_week ?? 1)
          : { recurrence_type: 'daily' as const, scheduled_weekdays: null, weekly_target_count: null };
      const perPeriod = Math.max(0.01, round2(absDelta / estimateSessions(goal, schedule)));
      const label = goal.metric_direction === 'decrease' ? 'To‘lov ajratish' : 'Jamg‘arma ajratish';
      milestones ??= buildPercentageMilestones(goal);
      tasks ??= [
        {
          title: `${label}: ${perPeriod} ${goal.unit}`,
          ...schedule,
          due_date: null,
          target_amount: perPeriod,
          unit: goal.unit,
          progress_mode: 'cumulative',
          sort_order: 0,
        },
      ];
      break;
    }

    case 'reading': {
      const schedule = resolveScheduleConfig(config, null, config.days_per_week ?? 7);
      const perSession = Math.max(
        0.01,
        round2(Math.ceil((absDelta / estimateSessions(goal, schedule)) * 100) / 100),
      );
      milestones ??= buildPercentageMilestones(goal);
      tasks ??= [
        {
          title: `O‘qish rejasi: ${perSession} ${goal.unit}`,
          ...schedule,
          due_date: null,
          target_amount: perSession,
          unit: goal.unit,
          progress_mode: 'cumulative',
          sort_order: 0,
        },
      ];
      break;
    }

    case 'weight': {
      notices.push(
        'Vazn kuzatuvi faqat shaxsiy qayd va progress uchun mo‘ljallangan; bu tibbiy tavsiya emas.',
      );
      const schedule = resolveScheduleConfig(
        { preferred_weekdays: config.preferred_weekdays ?? [1], days_per_week: config.days_per_week },
        [1],
        1,
      );
      if (!milestones) {
        milestones =
          goal.metric_direction === 'maintain'
            ? [
                {
                  title: `Maqsadli oraliqni saqlash: ${goal.target_value} ± ${config.tolerance ?? 1} ${goal.unit}`,
                  sort_order: 0,
                  target_value: goal.target_value,
                  target_date: goal.deadline_date,
                },
              ]
            : buildPercentageMilestones(goal, [0.5, 1]);
      }
      tasks ??= [
        {
          title: `Vazn o‘lchovini qayd etish (${goal.unit})`,
          ...schedule,
          due_date: null,
          target_amount: null,
          unit: goal.unit,
          progress_mode: 'measurement',
          sort_order: 0,
        },
      ];
      break;
    }

    case 'language': {
      const schedule = resolveScheduleConfig(config, [1, 2, 3, 4, 5], config.days_per_week ?? 5);
      milestones ??= buildPercentageMilestones(goal);
      if (!tasks) {
        const list: PlannedTask[] = [];
        if (goal.metric_mode === 'habit') {
          list.push({
            title: 'Til mashg‘uloti (kundalik odat)',
            ...schedule,
            due_date: null,
            target_amount: null,
            unit: null,
            progress_mode: 'habit',
            sort_order: 0,
          });
        } else {
          const perSession = Math.max(0.01, round2(absDelta / estimateSessions(goal, schedule)));
          list.push({
            title: `Til o‘rganish: ${perSession} ${goal.unit}`,
            ...schedule,
            due_date: null,
            target_amount: perSession,
            unit: goal.unit,
            progress_mode: 'cumulative',
            sort_order: 0,
          });
        }
        if (config.review_weekday) {
          list.push({
            title: 'Haftalik takrorlash va mustahkamlash',
            recurrence_type: 'weekly',
            scheduled_weekdays: [config.review_weekday],
            weekly_target_count: 1,
            due_date: null,
            target_amount: null,
            unit: null,
            progress_mode: 'habit',
            sort_order: 1,
          });
        }
        tasks = list;
      }
      break;
    }

    case 'running': {
      notices.push(
        'Yugurish rejasi siz tanlagan jadvalga asoslanadi; yuklamani shaxsiy holatingizga moslang.',
      );
      const schedule = resolveScheduleConfig(
        {
          preferred_weekdays:
            config.preferred_weekdays ?? (config.days_per_week ? undefined : [1, 3, 5]),
          days_per_week: config.days_per_week ?? 3,
        },
        [1, 3, 5],
        3,
      );
      milestones ??= buildPercentageMilestones(goal);
      if (!tasks) {
        const targetAmount =
          goal.metric_mode === 'cumulative'
            ? (config.session_target ?? Math.max(0.01, round2(absDelta / estimateSessions(goal, schedule))))
            : (config.session_target ?? null);
        tasks = [
          {
            title:
              targetAmount !== null
                ? `Yugurish mashg‘uloti: ${targetAmount} ${goal.unit}`
                : `Yugurish masofasini qayd etish (${goal.unit})`,
            ...schedule,
            due_date: null,
            target_amount: targetAmount,
            unit: goal.unit,
            progress_mode: goal.metric_mode,
            sort_order: 0,
          },
        ];
      }
      break;
    }

    case 'business': {
      milestones ??= buildPercentageMilestones(goal, [0.5, 1]);
      if (!tasks) {
        const weekdays = config.preferred_weekdays ?? [1, 3, 5];
        const weeks = Math.max(1, Math.ceil(totalDays / 7));
        const perWeek = Math.max(0.01, round2(absDelta / weeks));
        tasks = [
          {
            title: `Haftalik biznes natijasi: ${perWeek} ${goal.unit}`,
            recurrence_type: 'weekly',
            scheduled_weekdays: [...weekdays],
            weekly_target_count: weekdays.length,
            due_date: null,
            target_amount: Math.max(0.01, round2(perWeek / weekdays.length)),
            unit: goal.unit,
            progress_mode: 'cumulative',
            sort_order: 0,
          },
        ];
      }
      break;
    }

    case 'custom':
    default: {
      if (!milestones) {
        milestones =
          goal.metric_direction === 'maintain'
            ? [
                {
                  title: `Maqsadli oraliq: ${goal.target_value} ± ${config.tolerance ?? 1} ${goal.unit}`,
                  sort_order: 0,
                  target_value: goal.target_value,
                  target_date: goal.deadline_date,
                },
              ]
            : buildPercentageMilestones(goal);
      }
      if (!tasks) {
        const cadence = config.cadence ?? 'daily';
        const schedule =
          cadence === 'weekly' || config.preferred_weekdays || config.days_per_week
            ? resolveScheduleConfig(config, [1, 3, 5], config.days_per_week ?? 3)
            : { recurrence_type: 'daily' as const, scheduled_weekdays: null, weekly_target_count: null };
        const targetAmount =
          goal.metric_mode === 'cumulative'
            ? (config.session_target ?? Math.max(0.01, round2(absDelta / estimateSessions(goal, schedule))))
            : null;
        tasks = [
          {
            title:
              targetAmount !== null
                ? `${goal.title}: ${targetAmount} ${goal.unit}`
                : `${goal.title} — kunlik qayd`,
            ...schedule,
            due_date: null,
            target_amount: targetAmount,
            unit: targetAmount !== null ? goal.unit : null,
            progress_mode: goal.metric_mode,
            sort_order: 0,
          },
        ];
      }
      break;
    }
  }

  return { milestones, tasks, notices };
}

export const ruleBasedPlanningEngine: PlanningEngine = {
  mode: 'rule-based',
  generatePlan: generateRuleBasedPlan,
};

export function resolvePlanningEngine(mode: 'rule-based' | 'ai', aiEngine?: PlanningEngine): PlanningEngine | null {
  if (mode === 'rule-based') return ruleBasedPlanningEngine;
  if (mode === 'ai') return aiEngine ?? null;
  return null;
}
