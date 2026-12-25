import { describe, expect, it } from 'vitest';
import { createGoalSchema } from '@goaly/shared';
import {
  computeDateRangeForMonths,
  formatSelectedMonths,
  GOAL_HORIZON_LIST,
  inferGoalVisualTheme,
  PLAN_CATALOG,
  PLAN_CATEGORIES,
} from './plan-catalog.js';
import {
  computeDailyPrayerSchedule,
  formatCountdownUz,
  PRAYER_CITIES,
} from './prayer-times.js';

describe('100-Plan Uzbek Catalog & Prayer Times Engine', () => {
  it('provides exactly 100 valid, unique plans spanning all 10 categories and 5 horizons', () => {
    expect(PLAN_CATALOG.length).toBe(100);
    const ids = new Set(PLAN_CATALOG.map((p) => p.id));
    expect(ids.size).toBe(100);

    for (const cat of PLAN_CATEGORIES) {
      const count = PLAN_CATALOG.filter((p) => p.category === cat.id).length;
      expect(count).toBeGreaterThanOrEqual(8);
    }

    for (const h of GOAL_HORIZON_LIST) {
      const count = PLAN_CATALOG.filter((p) => p.horizon === h.id).length;
      expect(count).toBeGreaterThanOrEqual(8);
    }

    // Every single catalog plan must produce a valid createGoalSchema payload!
    for (const plan of PLAN_CATALOG) {
      const parsed = createGoalSchema.safeParse({
        title: plan.title,
        description: plan.subtitle,
        goal_type: plan.goalType,
        metric_mode: plan.metricMode,
        metric_direction: plan.direction,
        unit: plan.unit,
        start_value: plan.startValue,
        target_value: plan.targetValue,
        start_date: '2026-12-25',
        deadline_date: '2027-12-25',
        priority: plan.priority,
        planning_mode: 'rule-based',
        auto_plan: true,
        planning_config: {
          horizon: plan.horizon,
          ...(plan.horizon === 'monthly' ? { selected_months: [1, 2, 3] } : {}),
          template_id: plan.id,
          visual_theme: plan.visualTheme,
          quick_step: plan.quickStep,
          ...(plan.visualTheme === 'prayer' ? { prayer_city: 'Toshkent' } : {}),
        },
      });
      expect(parsed.success, `Catalog plan ${plan.id} failed validation`).toBe(true);
    }
  });

  it('infers visual themes intelligently for water, prayer, books, and savings', () => {
    expect(
      inferGoalVisualTheme({
        title: 'Kuniga 2 litr suv ichish',
        unit: 'ml',
        goal_type: 'custom',
        planning_config: {},
      }),
    ).toBe('water');

    expect(
      inferGoalVisualTheme({
        title: '5 vaqt Namoz o‘qish',
        unit: 'mahal',
        goal_type: 'custom',
        planning_config: {},
      }),
    ).toBe('prayer');

    expect(
      inferGoalVisualTheme({
        title: '12 ta kitob o‘qish',
        unit: 'kitob',
        goal_type: 'reading',
        planning_config: {},
      }),
    ).toBe('book');

    expect(
      inferGoalVisualTheme({
        title: '10 mln jamg‘arma',
        unit: 'mln so‘m',
        goal_type: 'savings',
        planning_config: {},
      }),
    ).toBe('savings');
  });

  it('formats selected months and computes accurate date ranges for monthly plans', () => {
    expect(formatSelectedMonths([3, 1, 2, 1])).toBe('Yan, Fev, Mar');
    const range = computeDateRangeForMonths([1, 2, 3], new Date('2026-12-25T05:00:00Z'));
    expect(range.startDate).toBe('2027-01-01');
    expect(range.deadlineDate).toBe('2027-03-31');
  });

  it('computes accurate chronological Uzbekistan prayer times and next-prayer countdown', () => {
    expect(PRAYER_CITIES.length).toBeGreaterThanOrEqual(10);
    // 2026-12-25 at 14:30 Tashkent time (= 09:30 UTC)
    const schedule = computeDailyPrayerSchedule({
      cityName: 'Toshkent',
      now: new Date('2026-12-25T09:30:00Z'),
    });

    expect(schedule.city.name).toBe('Toshkent');
    expect(schedule.prayers).toHaveLength(5);

    // Prayers must be strictly ascending throughout the day
    for (let i = 1; i < schedule.prayers.length; i += 1) {
      expect(schedule.prayers[i]!.minutesFromMidnight).toBeGreaterThan(
        schedule.prayers[i - 1]!.minutesFromMidnight,
      );
    }

    // At 14:30 in December Tashkent, next prayer must be Asr (around 15:20-15:45)
    expect(schedule.nextPrayer.key).toBe('asr');
    expect(schedule.nextIsTomorrow).toBe(false);
    expect(schedule.minutesUntilNext).toBeGreaterThan(20);
    expect(schedule.minutesUntilNext).toBeLessThan(120);
    expect(formatCountdownUz(95)).toBe('1 soat 35 daq qoldi');
    expect(formatCountdownUz(42)).toBe('42 daqiqa qoldi');
  });
});
