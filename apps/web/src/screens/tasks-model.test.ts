import { describe, expect, it } from 'vitest';
import { createModeScopedCheckInSchema } from '@goaly/shared';
import { getTasksViewState, getTodayTaskState, isTaskComplete } from './tasks-model.js';

const baseTask = {
  id: 'task-1', goal_id: 'goal-1', goal_title: 'Kitob o‘qish', title: '20 sahifa',
  recurrence_type: 'daily' as const, progress_mode: 'cumulative' as const, target_amount: 20,
  unit: 'sahifa', due_date: null, is_overdue: false, today_check_ins: [], today_total_delta: 0,
};

describe('daily task model', () => {
  it('maps loading, empty, error, and ready states', () => {
    expect(getTasksViewState(true, '', 0)).toBe('loading');
    expect(getTasksViewState(false, '', 0)).toBe('empty');
    expect(getTasksViewState(false, 'xato', 0)).toBe('error');
    expect(getTasksViewState(false, '', 1)).toBe('ready');
  });

  it('requires the cumulative target before a task is complete', () => {
    expect(isTaskComplete(baseTask)).toBe(false);
    expect(isTaskComplete({ ...baseTask, today_total_delta: 20, today_check_ins: [{ status: 'partial' } as never] })).toBe(true);
    expect(isTaskComplete({ ...baseTask, progress_mode: 'habit', today_check_ins: [{ status: 'done' } as never] })).toBe(true);
    expect(getTodayTaskState({ ...baseTask, today_check_ins: [{ status: 'skipped' } as never] })).toBe('skipped');
  });

  it('validates check-in fields by the selected entry mode', () => {
    const base = { task_id: null, status: 'done', value_delta: null, recorded_value: null, note: null, occurred_on: '2026-12-24', idempotency_key: '00000000-0000-4000-8000-000000000111' };
    expect(createModeScopedCheckInSchema('cumulative').safeParse({ ...base, value_delta: 10 }).success).toBe(true);
    expect(createModeScopedCheckInSchema('cumulative').safeParse(base).success).toBe(false);
    expect(createModeScopedCheckInSchema('measurement').safeParse({ ...base, recorded_value: 70 }).success).toBe(true);
    expect(createModeScopedCheckInSchema('habit').safeParse(base).success).toBe(true);
  });
});
