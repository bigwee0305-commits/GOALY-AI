import { describe, expect, it } from 'vitest';
import { createGoalSchema, listGoalsQuerySchema, updateGoalSchema } from './goal.js';

const baseDates = {
  start_date: '2026-12-25',
  deadline_date: '2027-03-25',
};

describe('goal schemas', () => {
  describe('valid payloads for all 7 goal types', () => {
    it('accepts savings goal (increase and debt-decrease)', () => {
      expect(
        createGoalSchema.safeParse({
          title: 'Zaxira jamg‘armasi',
          goal_type: 'savings',
          metric_mode: 'cumulative',
          metric_direction: 'increase',
          unit: 'UZS',
          start_value: 0,
          target_value: 12000000,
          ...baseDates,
          planning_config: { cadence: 'weekly', preferred_weekdays: [5] },
        }).success,
      ).toBe(true);

      expect(
        createGoalSchema.safeParse({
          title: 'Qarzni yopish',
          goal_type: 'savings',
          metric_mode: 'cumulative',
          metric_direction: 'decrease',
          unit: 'UZS',
          start_value: 5000000,
          target_value: 0,
          ...baseDates,
        }).success,
      ).toBe(true);
    });

    it('accepts reading goal', () => {
      expect(
        createGoalSchema.safeParse({
          title: 'Kitob o‘qish',
          goal_type: 'reading',
          metric_mode: 'cumulative',
          metric_direction: 'increase',
          unit: 'pages',
          start_value: 0,
          target_value: 450,
          ...baseDates,
          planning_config: { days_per_week: 6, preferred_weekdays: [1, 2, 3, 4, 5, 6] },
        }).success,
      ).toBe(true);
    });

    it('accepts weight goal for decrease, increase, and maintain', () => {
      expect(
        createGoalSchema.safeParse({
          title: 'Vazn kuzatuvi',
          goal_type: 'weight',
          metric_mode: 'measurement',
          metric_direction: 'decrease',
          unit: 'kg',
          start_value: 88.5,
          target_value: 80,
          ...baseDates,
        }).success,
      ).toBe(true);

      expect(
        createGoalSchema.safeParse({
          title: 'Vaznni saqlash',
          goal_type: 'weight',
          metric_mode: 'measurement',
          metric_direction: 'maintain',
          unit: 'kg',
          start_value: 75,
          target_value: 75,
          ...baseDates,
          planning_config: { tolerance: 1.5 },
        }).success,
      ).toBe(true);
    });

    it('accepts language goal (cumulative and habit)', () => {
      expect(
        createGoalSchema.safeParse({
          title: 'Ingliz tili so‘z boyligi',
          goal_type: 'language',
          metric_mode: 'cumulative',
          metric_direction: 'increase',
          unit: 'words',
          start_value: 0,
          target_value: 600,
          ...baseDates,
          planning_config: { preferred_weekdays: [1, 2, 3, 4, 5], review_weekday: 6 },
        }).success,
      ).toBe(true);

      expect(
        createGoalSchema.safeParse({
          title: 'Har kuni til mashqi',
          goal_type: 'language',
          metric_mode: 'habit',
          metric_direction: 'increase',
          unit: 'days',
          start_value: 0,
          target_value: 60,
          ...baseDates,
        }).success,
      ).toBe(true);
    });

    it('accepts running goal (cumulative and measurement)', () => {
      expect(
        createGoalSchema.safeParse({
          title: 'Oylik yugurish masofasi',
          goal_type: 'running',
          metric_mode: 'cumulative',
          metric_direction: 'increase',
          unit: 'km',
          start_value: 0,
          target_value: 60.5,
          ...baseDates,
        }).success,
      ).toBe(true);

      expect(
        createGoalSchema.safeParse({
          title: '10 km masofaga chiqish',
          goal_type: 'running',
          metric_mode: 'measurement',
          metric_direction: 'increase',
          unit: 'km',
          start_value: 2.5,
          target_value: 10,
          ...baseDates,
          planning_config: { preferred_weekdays: [1, 3, 5], session_target: 3.5 },
        }).success,
      ).toBe(true);
    });

    it('accepts business goal with user-defined milestones and tasks', () => {
      expect(
        createGoalSchema.safeParse({
          title: 'MVP ishga tushirish',
          goal_type: 'business',
          metric_mode: 'cumulative',
          metric_direction: 'increase',
          unit: 'tasks',
          start_value: 0,
          target_value: 12,
          ...baseDates,
          planning_config: {
            initial_milestones: [{ title: 'Landing sahifa', target_date: '2027-01-20' }],
            initial_tasks: [{ title: 'Domen ulash', due_date: '2027-01-10', target_amount: 1 }],
          },
        }).success,
      ).toBe(true);
    });

    it('accepts custom goal in all 3 modes', () => {
      expect(
        createGoalSchema.safeParse({
          title: 'Fortepiano mashqi',
          goal_type: 'custom',
          metric_mode: 'cumulative',
          metric_direction: 'increase',
          unit: 'hours',
          start_value: 0,
          target_value: 30,
          start_date: '2026-12-25',
          deadline_date: '2026-12-25', // boundary: deadline_date === start_date
        }).success,
      ).toBe(true);

      expect(
        createGoalSchema.safeParse({
          title: '30 kunlik tonggi odat',
          goal_type: 'custom',
          metric_mode: 'habit',
          metric_direction: 'increase',
          unit: 'days',
          start_value: 0,
          target_value: 30,
          ...baseDates,
        }).success,
      ).toBe(true);

      expect(
        createGoalSchema.safeParse({
          title: 'Harorat nazorati',
          goal_type: 'custom',
          metric_mode: 'measurement',
          metric_direction: 'maintain',
          unit: 'C',
          start_value: 22,
          target_value: 22,
          ...baseDates,
          planning_config: { tolerance: 0.5 },
        }).success,
      ).toBe(true);
    });
  });

  describe('invalid goal configurations', () => {
    it('rejects deadline_date earlier than start_date', () => {
      expect(
        createGoalSchema.safeParse({
          title: 'Muddat xato',
          goal_type: 'custom',
          metric_mode: 'cumulative',
          metric_direction: 'increase',
          unit: 'hours',
          start_value: 0,
          target_value: 10,
          start_date: '2026-12-25',
          deadline_date: '2026-12-24',
        }).success,
      ).toBe(false);
    });

    it('enforces increase, decrease, and maintain rules', () => {
      // increase requires target > start
      expect(
        createGoalSchema.safeParse({
          title: 'Increase xato',
          goal_type: 'custom',
          metric_mode: 'cumulative',
          metric_direction: 'increase',
          unit: 'points',
          start_value: 10,
          target_value: 10,
          ...baseDates,
        }).success,
      ).toBe(false);

      // decrease requires target < start
      expect(
        createGoalSchema.safeParse({
          title: 'Decrease xato',
          goal_type: 'custom',
          metric_mode: 'cumulative',
          metric_direction: 'decrease',
          unit: 'points',
          start_value: 10,
          target_value: 12,
          ...baseDates,
        }).success,
      ).toBe(false);

      // maintain only allowed with measurement
      expect(
        createGoalSchema.safeParse({
          title: 'Maintain cumulative xato',
          goal_type: 'custom',
          metric_mode: 'cumulative',
          metric_direction: 'maintain',
          unit: 'points',
          start_value: 10,
          target_value: 10,
          ...baseDates,
        }).success,
      ).toBe(false);
    });

    it('enforces habit rules (start_value = 0, integer target_value >= 1, increase)', () => {
      expect(
        createGoalSchema.safeParse({
          title: 'Habit start nonzero',
          goal_type: 'custom',
          metric_mode: 'habit',
          metric_direction: 'increase',
          unit: 'days',
          start_value: 1,
          target_value: 30,
          ...baseDates,
        }).success,
      ).toBe(false);

      expect(
        createGoalSchema.safeParse({
          title: 'Habit decimal target',
          goal_type: 'custom',
          metric_mode: 'habit',
          metric_direction: 'increase',
          unit: 'days',
          start_value: 0,
          target_value: 10.5,
          ...baseDates,
        }).success,
      ).toBe(false);

      expect(
        createGoalSchema.safeParse({
          title: 'Habit target below 1',
          goal_type: 'custom',
          metric_mode: 'habit',
          metric_direction: 'increase',
          unit: 'days',
          start_value: 0,
          target_value: 0.5,
          ...baseDates,
        }).success,
      ).toBe(false);
    });

    it('rejects invalid goal-type specific combinations and weight bounds', () => {
      // savings cannot be measurement
      expect(
        createGoalSchema.safeParse({
          title: 'Savings measurement',
          goal_type: 'savings',
          metric_mode: 'measurement',
          metric_direction: 'increase',
          unit: 'UZS',
          start_value: 0,
          target_value: 1000,
          ...baseDates,
        }).success,
      ).toBe(false);

      // reading cannot be decrease
      expect(
        createGoalSchema.safeParse({
          title: 'Reading decrease',
          goal_type: 'reading',
          metric_mode: 'cumulative',
          metric_direction: 'decrease',
          unit: 'pages',
          start_value: 100,
          target_value: 0,
          ...baseDates,
        }).success,
      ).toBe(false);

      // weight out of bounds or invalid unit
      expect(
        createGoalSchema.safeParse({
          title: 'Weight too low',
          goal_type: 'weight',
          metric_mode: 'measurement',
          metric_direction: 'decrease',
          unit: 'kg',
          start_value: 70,
          target_value: 15,
          ...baseDates,
        }).success,
      ).toBe(false);

      expect(
        createGoalSchema.safeParse({
          title: 'Weight bad unit',
          goal_type: 'weight',
          metric_mode: 'measurement',
          metric_direction: 'decrease',
          unit: 'tons',
          start_value: 80,
          target_value: 70,
          ...baseDates,
        }).success,
      ).toBe(false);

      // language cannot be measurement
      expect(
        createGoalSchema.safeParse({
          title: 'Language measurement',
          goal_type: 'language',
          metric_mode: 'measurement',
          metric_direction: 'increase',
          unit: 'words',
          start_value: 0,
          target_value: 500,
          ...baseDates,
        }).success,
      ).toBe(false);

      // running cannot be habit
      expect(
        createGoalSchema.safeParse({
          title: 'Running habit',
          goal_type: 'running',
          metric_mode: 'habit',
          metric_direction: 'increase',
          unit: 'days',
          start_value: 0,
          target_value: 20,
          ...baseDates,
        }).success,
      ).toBe(false);

      // business cannot be measurement
      expect(
        createGoalSchema.safeParse({
          title: 'Business measurement',
          goal_type: 'business',
          metric_mode: 'measurement',
          metric_direction: 'increase',
          unit: 'tasks',
          start_value: 0,
          target_value: 5,
          ...baseDates,
        }).success,
      ).toBe(false);

      // planning_config days_per_week mismatch
      expect(
        createGoalSchema.safeParse({
          title: 'Planning mismatch',
          goal_type: 'reading',
          metric_mode: 'cumulative',
          metric_direction: 'increase',
          unit: 'pages',
          start_value: 0,
          target_value: 300,
          ...baseDates,
          planning_config: { days_per_week: 3, preferred_weekdays: [1, 2] },
        }).success,
      ).toBe(false);
    });

    it('validates updateGoalSchema and listGoalsQuerySchema', () => {
      expect(updateGoalSchema.safeParse({}).success).toBe(false);
      expect(updateGoalSchema.safeParse({ status: 'paused', recalculate_plan: false }).success).toBe(
        true,
      );
      expect(updateGoalSchema.safeParse({ status: 'archived' }).success).toBe(false);

      const parsedQuery = listGoalsQuerySchema.safeParse({ limit: '25', status: 'active' });
      expect(parsedQuery.success).toBe(true);
      if (parsedQuery.success) {
        expect(parsedQuery.data.limit).toBe(25);
      }
      expect(listGoalsQuerySchema.safeParse({ limit: '100' }).success).toBe(false);
    });

    it('validates horizon, selected_months, visual_theme, quick_step, and prayer_city in planning_config', () => {
      expect(
        createGoalSchema.safeParse({
          title: 'Kuniga 2 litr suv ichish',
          goal_type: 'custom',
          metric_mode: 'cumulative',
          metric_direction: 'increase',
          unit: 'ml',
          start_value: 0,
          target_value: 2000,
          ...baseDates,
          planning_config: {
            horizon: 'monthly',
            selected_months: [1, 2, 3],
            template_id: 'water-2l',
            visual_theme: 'water',
            quick_step: 250,
            prayer_city: 'Toshkent',
          },
        }).success,
      ).toBe(true);

      // Duplicate months rejected
      expect(
        createGoalSchema.safeParse({
          title: 'Takroriy oylar',
          goal_type: 'custom',
          metric_mode: 'habit',
          metric_direction: 'increase',
          unit: 'kun',
          start_value: 0,
          target_value: 30,
          ...baseDates,
          planning_config: {
            horizon: 'monthly',
            selected_months: [1, 1],
          },
        }).success,
      ).toBe(false);
    });
  });
});
