import { fromScaledInt } from '../validation.js';
import { addDays, diffDays } from './timezone.js';

/**
 * Progress, Pace va Streak hisoblash dvigateli (`tgcloud/lib/domain/progress.js`).
 *
 * `habit + partial` siyosati (Phase 2.2 Variant A — default):
 * - `partial` ham progress (`current_value`), ham `streak` hisobiga kiradi;
 * - Bitta lokal `occurred_on` kunida bir nechta check-in bo'lsa, kunlik ustuvorlik:
 *   `done > partial > skipped`;
 * - Statistika javobida `done_days` va `partial_days` alohida shaffof qaytariladi.
 * Ushbu xulq `DEFAULT_HABIT_POLICY` orqali bir joyda boshqariladi.
 */

export const DEFAULT_HABIT_POLICY = Object.freeze({
  partialCountsForProgress: true,
  partialCountsForStreak: true,
});

const DAY_STATUS_PRIORITY = Object.freeze({
  skipped: 1,
  partial: 2,
  done: 3,
});

function round2(value) {
  return Math.round(value * 100) / 100;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function filterActiveCheckIns(checkIns = []) {
  return checkIns.filter((c) => c && c.voided_at == null);
}

/**
 * `check_ins` (Source of Truth) dan `goals.current_value_x100` ni sof JS da qayta hisoblaydi.
 * SQL correlated-subquery UPDATE bilan 100% bir xil semantikada bo'lishi shart.
 */
export function deriveCurrentValueX100(goal, checkIns = [], policy = DEFAULT_HABIT_POLICY) {
  const active = filterActiveCheckIns(checkIns);

  if (goal.metric_mode === 'cumulative') {
    const sumDelta = active
      .filter((c) => c.entry_type === 'cumulative' && (c.status === 'done' || c.status === 'partial'))
      .reduce((acc, c) => acc + Number(c.value_delta_x100 ?? 0), 0);

    return goal.metric_direction === 'decrease'
      ? goal.start_value_x100 - sumDelta
      : goal.start_value_x100 + sumDelta;
  }

  if (goal.metric_mode === 'measurement') {
    const measurements = active
      .filter((c) => c.entry_type === 'measurement' && c.status === 'done' && c.recorded_value_x100 != null)
      .sort((a, b) => {
        if (a.occurred_on !== b.occurred_on) return a.occurred_on > b.occurred_on ? -1 : 1;
        if (a.created_at !== b.created_at) return a.created_at > b.created_at ? -1 : 1;
        if (a.id !== b.id) return a.id > b.id ? -1 : 1;
        return 0;
      });

    return measurements.length > 0 ? measurements[0].recorded_value_x100 : goal.start_value_x100;
  }

  // habit: bajarilgan noyob lokal kunlar soni × 100
  const allowedStatuses = policy.partialCountsForProgress ? ['done', 'partial'] : ['done'];
  const distinctDays = new Set(
    active
      .filter((c) => c.entry_type === 'habit' && allowedStatuses.includes(c.status))
      .map((c) => c.occurred_on),
  );
  return distinctDays.size * 100;
}

/**
 * Bir kunda bir nechta check-in bo'lganda `done > partial > skipped` ustuvorligi bilan
 * kunlik holatlarni yig'adi va streak (`current_days`, `longest_days`, `done_days`, `partial_days`)
 * hisoblaydi.
 */
export function computeStreak(checkIns = [], asOfDate, policy = DEFAULT_HABIT_POLICY) {
  const active = filterActiveCheckIns(checkIns);
  const byDate = new Map();

  for (const item of active) {
    const prev = byDate.get(item.occurred_on);
    if (!prev || DAY_STATUS_PRIORITY[item.status] > DAY_STATUS_PRIORITY[prev]) {
      byDate.set(item.occurred_on, item.status);
    }
  }

  let doneDays = 0;
  let partialDays = 0;
  const activeStreakDates = [];

  for (const [date, status] of byDate.entries()) {
    if (status === 'done') {
      doneDays += 1;
      activeStreakDates.push(date);
    } else if (status === 'partial') {
      partialDays += 1;
      if (policy.partialCountsForStreak) {
        activeStreakDates.push(date);
      }
    }
  }

  activeStreakDates.sort();

  let longestDays = 0;
  let running = 0;
  let prevDate = null;
  for (const date of activeStreakDates) {
    if (prevDate !== null && diffDays(prevDate, date) === 1) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > longestDays) longestDays = running;
    prevDate = date;
  }

  let currentDays = 0;
  if (activeStreakDates.length > 0 && asOfDate) {
    const yesterday = addDays(asOfDate, -1);
    const eligibleDates = activeStreakDates.filter((d) => d <= asOfDate);
    if (eligibleDates.length > 0) {
      const latest = eligibleDates[eligibleDates.length - 1];
      if (latest === asOfDate || latest === yesterday) {
        currentDays = 1;
        for (let i = eligibleDates.length - 2; i >= 0; i -= 1) {
          if (diffDays(eligibleDates[i], eligibleDates[i + 1]) === 1) {
            currentDays += 1;
          } else {
            break;
          }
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

export function isGoalTargetReached(goal, currentValueX100 = goal.current_value_x100) {
  if (goal.metric_direction === 'increase') {
    return currentValueX100 >= goal.target_value_x100;
  }
  if (goal.metric_direction === 'decrease') {
    return currentValueX100 <= goal.target_value_x100;
  }
  return false;
}

export function computeGoalMetrics({
  goal,
  checkIns = [],
  asOfDate,
  useLiveCurrentValue = false,
  policy = DEFAULT_HABIT_POLICY,
}) {
  const startValue = fromScaledInt(goal.start_value_x100);
  const targetValue = fromScaledInt(goal.target_value_x100);
  const currentValueX100 = useLiveCurrentValue
    ? deriveCurrentValueX100(goal, checkIns, policy)
    : goal.current_value_x100;
  const currentValue = fromScaledInt(currentValueX100);

  const totalDays = Math.max(1, diffDays(goal.start_date, goal.deadline_date) + 1);
  const daysRemaining = Math.max(0, diffDays(asOfDate, goal.deadline_date));
  const streak = computeStreak(checkIns, asOfDate, policy);

  let progressPercent = 0;
  let paceStatus = 'on_track';
  let requiredDailyRate = null;
  let currentDailyRate = null;
  let inTargetBand;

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
    current_value_x100: currentValueX100,
    current_value: currentValue,
    target_value: targetValue,
    progress_percent: progressPercent,
    pace_status: paceStatus,
    days_remaining: daysRemaining,
    required_daily_rate: requiredDailyRate,
    current_daily_rate: currentDailyRate,
    streak_days: streak.current_days,
    streak,
    goal_completed: isGoalTargetReached(goal, currentValueX100),
    ...(inTargetBand !== undefined ? { in_target_band: inTargetBand } : {}),
  };
}
