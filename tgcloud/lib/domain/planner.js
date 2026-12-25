import { createCoreInvalidStateError as createInvalidStateError } from '../errors-core.js';
import { addDays, countScheduledOccurrences, diffDays } from './timezone.js';

/**
 * Deterministik MVP Planning Engine (`tgcloud/lib/domain/planner.js`).
 *
 * Kelajakda AI planning engine ulash uchun `createPlanningEngineRegistry` orqali
 * alohida interfeys (`{ mode, generatePlan(goal) }`) saqlanadi.
 * MVP da faqat `rule-based` rejim ishlaydi; `planning_mode = 'ai'` aniq `INVALID_STATE`
 * bilan rad etiladi.
 */

function round2(value) {
  return Math.round(value * 100) / 100;
}

function clampDate(isoDate, minDate, maxDate) {
  if (isoDate < minDate) return minDate;
  if (isoDate > maxDate) return maxDate;
  return isoDate;
}

function buildPercentageMilestones(goal, fractions = [0.25, 0.5, 0.75, 1]) {
  const totalDays = Math.max(1, diffDays(goal.start_date, goal.deadline_date) + 1);
  const selected =
    totalDays < 4 ? [1] : totalDays < 14 ? [0.5, 1] : fractions;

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
      goal.metric_mode === 'habit'
        ? Math.max(1, Math.round(rawValue))
        : round2(rawValue);
    const pct = Math.round(ratio * 100);
    return {
      title: `${pct}% bosqich — ${targetValue} ${goal.unit}`,
      sort_order: idx,
      target_value: targetValue,
      target_date: targetDate,
    };
  });
}

function resolveScheduleConfig(config = {}, defaultWeekdays = null, defaultDaysPerWeek = null) {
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
      scheduled_weekdays: defaultWeekdays && defaultWeekdays.length === daysPerWeek ? [...defaultWeekdays] : null,
      weekly_target_count: daysPerWeek,
    };
  }
  return {
    recurrence_type: 'daily',
    scheduled_weekdays: null,
    weekly_target_count: null,
  };
}

function estimateSessions(goal, schedule) {
  const totalDays = Math.max(1, diffDays(goal.start_date, goal.deadline_date) + 1);
  if (schedule.recurrence_type === 'daily') {
    return totalDays;
  }
  if (schedule.scheduled_weekdays) {
    return Math.max(
      1,
      countScheduledOccurrences(goal.start_date, goal.deadline_date, schedule.scheduled_weekdays),
    );
  }
  const count = schedule.weekly_target_count ?? 3;
  return Math.max(1, Math.ceil((totalDays / 7) * count));
}

function buildInitialMilestones(goal, config) {
  if (!Array.isArray(config.initial_milestones) || config.initial_milestones.length === 0) {
    return null;
  }
  return config.initial_milestones.map((item, idx) => ({
    title: item.title,
    sort_order: idx,
    target_value: item.target_value ?? null,
    target_date: item.target_date ? clampDate(item.target_date, goal.start_date, goal.deadline_date) : null,
  }));
}

function buildInitialTasks(goal, config) {
  if (!Array.isArray(config.initial_tasks) || config.initial_tasks.length === 0) {
    return null;
  }
  return config.initial_tasks.map((item, idx) => ({
    title: item.title,
    recurrence_type: 'once',
    scheduled_weekdays: null,
    weekly_target_count: null,
    due_date: item.due_date ? clampDate(item.due_date, goal.start_date, goal.deadline_date) : goal.deadline_date,
    target_amount: item.target_amount ?? null,
    unit: item.target_amount != null ? goal.unit : null,
    progress_mode: goal.metric_mode,
    sort_order: idx,
  }));
}

export function generateRuleBasedPlan(goal) {
  const config = goal.planning_config ?? {};
  const totalDays = Math.max(1, diffDays(goal.start_date, goal.deadline_date) + 1);
  const absDelta = Math.abs(goal.target_value - goal.start_value);
  const notices = [];

  let milestones = buildInitialMilestones(goal, config);
  let tasks = buildInitialTasks(goal, config);

  switch (goal.goal_type) {
    case 'savings': {
      const cadence = config.cadence ?? (totalDays >= 28 ? 'weekly' : 'daily');
      const schedule =
        cadence === 'weekly'
          ? resolveScheduleConfig(config, [5], config.days_per_week ?? 1)
          : { recurrence_type: 'daily', scheduled_weekdays: null, weekly_target_count: null };
      const sessions = estimateSessions(goal, schedule);
      const perPeriod = Math.max(0.01, round2(absDelta / sessions));
      const actionLabel = goal.metric_direction === 'decrease' ? 'To‘lov ajratish' : 'Jamg‘arma ajratish';

      milestones ??= buildPercentageMilestones(goal);
      tasks ??= [
        {
          title: `${actionLabel}: ${perPeriod} ${goal.unit}`,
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
      const sessions = estimateSessions(goal, schedule);
      const perSession = Math.max(0.01, round2(Math.ceil((absDelta / sessions) * 100) / 100));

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
        {
          preferred_weekdays: config.preferred_weekdays ?? [1],
          days_per_week: config.days_per_week,
        },
        [1],
        1,
      );

      if (!milestones) {
        if (goal.metric_direction === 'maintain') {
          const tol = config.tolerance ?? 1;
          milestones = [
            {
              title: `Maqsadli oraliqni saqlash: ${goal.target_value} ± ${tol} ${goal.unit}`,
              sort_order: 0,
              target_value: goal.target_value,
              target_date: goal.deadline_date,
            },
          ];
        } else {
          milestones = buildPercentageMilestones(goal, [0.5, 1]);
        }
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
      const sessions = estimateSessions(goal, schedule);
      milestones ??= buildPercentageMilestones(goal);

      if (!tasks) {
        const list = [];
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
          const perSession = Math.max(0.01, round2(absDelta / sessions));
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
          preferred_weekdays: config.preferred_weekdays ?? (config.days_per_week ? undefined : [1, 3, 5]),
          days_per_week: config.days_per_week ?? 3,
        },
        [1, 3, 5],
        3,
      );
      const sessions = estimateSessions(goal, schedule);
      milestones ??= buildPercentageMilestones(goal);

      if (!tasks) {
        const targetAmount =
          goal.metric_mode === 'cumulative'
            ? (config.session_target ?? Math.max(0.01, round2(absDelta / sessions)))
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
        const weeks = Math.max(1, Math.ceil(totalDays / 7));
        const perWeek = Math.max(0.01, round2(absDelta / weeks));
        tasks = [
          {
            title: `Haftalik biznes natijasi: ${perWeek} ${goal.unit}`,
            recurrence_type: 'weekly',
            scheduled_weekdays: config.preferred_weekdays ?? [1, 3, 5],
            weekly_target_count: (config.preferred_weekdays ?? [1, 3, 5]).length,
            due_date: null,
            target_amount: Math.max(0.01, round2(perWeek / (config.preferred_weekdays ?? [1, 3, 5]).length)),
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
        if (goal.metric_direction === 'maintain') {
          const tol = config.tolerance ?? 1;
          milestones = [
            {
              title: `Maqsadli oraliq: ${goal.target_value} ± ${tol} ${goal.unit}`,
              sort_order: 0,
              target_value: goal.target_value,
              target_date: goal.deadline_date,
            },
          ];
        } else {
          milestones = buildPercentageMilestones(goal);
        }
      }

      if (!tasks) {
        const cadence = config.cadence ?? 'daily';
        const schedule =
          cadence === 'weekly' || config.preferred_weekdays || config.days_per_week
            ? resolveScheduleConfig(config, [1, 3, 5], config.days_per_week ?? 3)
            : { recurrence_type: 'daily', scheduled_weekdays: null, weekly_target_count: null };
        const sessions = estimateSessions(goal, schedule);
        const targetAmount =
          goal.metric_mode === 'cumulative'
            ? (config.session_target ?? Math.max(0.01, round2(absDelta / sessions)))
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

  return {
    milestones,
    tasks,
    notices,
  };
}

export const ruleBasedPlanningEngine = Object.freeze({
  mode: 'rule-based',
  generatePlan: generateRuleBasedPlan,
});

export function createPlanningEngineRegistry({
  ruleBasedEngine = ruleBasedPlanningEngine,
  aiEngine = null,
} = {}) {
  return {
    resolve(mode) {
      if (mode === 'rule-based') {
        return ruleBasedEngine;
      }
      if (mode === 'ai') {
        if (!aiEngine) {
          throw createInvalidStateError('AI rejalashtirish MVP bosqichida hali yoqilmagan');
        }
        return aiEngine;
      }
      throw createInvalidStateError(`Noma‘lum planning_mode: ${String(mode)}`);
    },
  };
}
