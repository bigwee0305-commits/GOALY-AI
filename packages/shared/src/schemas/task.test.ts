import { describe, expect, it } from 'vitest';
import { createTaskSchema, todayTasksQuerySchema, updateTaskSchema } from './task.js';

const GOAL_ID = '550e8400-e29b-41d4-a716-446655440000';

describe('task schemas', () => {
  it('accepts valid once, daily, and weekly tasks', () => {
    expect(
      createTaskSchema.safeParse({
        goal_id: GOAL_ID,
        title: 'Domen sotib olish',
        recurrence_type: 'once',
        due_date: '2026-12-30',
        target_amount: 1,
        unit: 'tasks',
        progress_mode: 'cumulative',
      }).success,
    ).toBe(true);

    expect(
      createTaskSchema.safeParse({
        goal_id: GOAL_ID,
        title: '18 bet o‘qish',
        recurrence_type: 'daily',
        target_amount: 18,
        unit: 'pages',
        progress_mode: 'cumulative',
      }).success,
    ).toBe(true);

    expect(
      createTaskSchema.safeParse({
        goal_id: GOAL_ID,
        title: 'Dush/Chor/Jum yugurish',
        recurrence_type: 'weekly',
        scheduled_weekdays: [1, 3, 5],
        weekly_target_count: 3,
        target_amount: 5.5,
        unit: 'km',
        progress_mode: 'cumulative',
      }).success,
    ).toBe(true);

    expect(
      createTaskSchema.safeParse({
        goal_id: GOAL_ID,
        title: 'Haftasiga 4 marta mashq',
        recurrence_type: 'weekly',
        weekly_target_count: 4,
        progress_mode: 'habit',
      }).success,
    ).toBe(true);
  });

  it('rejects invalid recurrence and schedule combinations', () => {
    // weekly requires scheduled_weekdays or weekly_target_count
    expect(
      createTaskSchema.safeParse({
        goal_id: GOAL_ID,
        title: 'Jadvalsiz haftalik',
        recurrence_type: 'weekly',
        progress_mode: 'habit',
      }).success,
    ).toBe(false);

    // weekly mismatch between weekdays length and weekly_target_count
    expect(
      createTaskSchema.safeParse({
        goal_id: GOAL_ID,
        title: 'Mos kelmaydigan haftalik',
        recurrence_type: 'weekly',
        scheduled_weekdays: [1, 3],
        weekly_target_count: 3,
        progress_mode: 'habit',
      }).success,
    ).toBe(false);

    // weekly cannot have due_date
    expect(
      createTaskSchema.safeParse({
        goal_id: GOAL_ID,
        title: 'Due date bilan haftalik',
        recurrence_type: 'weekly',
        scheduled_weekdays: [1],
        due_date: '2026-12-30',
        progress_mode: 'habit',
      }).success,
    ).toBe(false);

    // daily cannot have weekdays or due_date
    expect(
      createTaskSchema.safeParse({
        goal_id: GOAL_ID,
        title: 'Daily + weekdays',
        recurrence_type: 'daily',
        scheduled_weekdays: [1, 2],
        progress_mode: 'habit',
      }).success,
    ).toBe(false);

    // once cannot have weekdays
    expect(
      createTaskSchema.safeParse({
        goal_id: GOAL_ID,
        title: 'Once + weekdays',
        recurrence_type: 'once',
        scheduled_weekdays: [1],
        progress_mode: 'cumulative',
      }).success,
    ).toBe(false);

    // invalid weekdays and target_amount
    expect(
      createTaskSchema.safeParse({
        goal_id: GOAL_ID,
        title: 'Noto‘g‘ri kun',
        recurrence_type: 'weekly',
        scheduled_weekdays: [0, 8],
        progress_mode: 'habit',
      }).success,
    ).toBe(false);

    expect(
      createTaskSchema.safeParse({
        goal_id: GOAL_ID,
        title: 'Nol target_amount',
        recurrence_type: 'daily',
        target_amount: 0,
        progress_mode: 'cumulative',
      }).success,
    ).toBe(false);
  });

  it('validates updateTaskSchema and todayTasksQuerySchema', () => {
    expect(updateTaskSchema.safeParse({}).success).toBe(false);
    expect(
      updateTaskSchema.safeParse({
        scheduled_weekdays: [2, 4, 6],
        weekly_target_count: 3,
      }).success,
    ).toBe(true);
    expect(
      updateTaskSchema.safeParse({
        scheduled_weekdays: [2, 4],
        weekly_target_count: 3,
      }).success,
    ).toBe(false);

    expect(todayTasksQuerySchema.safeParse({ date: '2026-12-24', goal_id: GOAL_ID }).success).toBe(
      true,
    );
    expect(todayTasksQuerySchema.safeParse({ date: '2026-02-29' }).success).toBe(false);
  });
});
