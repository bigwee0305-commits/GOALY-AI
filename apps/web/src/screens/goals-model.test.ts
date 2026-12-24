import { describe, expect, it, vi } from 'vitest';
import { createGoalSchema } from '@goaly/shared';
import { createRequestSequence, createSubmissionGuard, isGoalListEmpty } from './goals-model.js';

const validGoal = {
  title: 'Kitob o‘qish', goal_type: 'reading', metric_mode: 'cumulative', metric_direction: 'increase',
  unit: 'kitob', start_value: 0, target_value: 12, start_date: '2026-01-01', deadline_date: '2026-12-31',
};

describe('Goals UI model', () => {
  it('marks older overlapping requests as stale', () => {
    const sequence = createRequestSequence();
    const first = sequence.next();
    const second = sequence.next();
    expect(sequence.isCurrent(first)).toBe(false);
    expect(sequence.isCurrent(second)).toBe(true);
  });

  it('shows empty state only after a successful empty load', () => {
    expect(isGoalListEmpty(true, '', [])).toBe(false);
    expect(isGoalListEmpty(false, 'API xatosi', [])).toBe(false);
    expect(isGoalListEmpty(false, '', [])).toBe(true);
  });

  it('validates create payloads with the shared backend schema', () => {
    expect(createGoalSchema.safeParse(validGoal).success).toBe(true);
    expect(createGoalSchema.safeParse({ ...validGoal, title: ' ' }).success).toBe(false);
    expect(createGoalSchema.safeParse({ ...validGoal, target_value: -1 }).success).toBe(false);
  });

  it('does not start a duplicate mutation while one is in flight', async () => {
    const guard = createSubmissionGuard();
    let resolveFirst!: (value: string) => void;
    const first = vi.fn(() => new Promise<string>((resolve) => { resolveFirst = resolve; }));
    const firstRun = guard(first);
    await expect(guard(vi.fn().mockResolvedValue('duplicate'))).resolves.toBeUndefined();
    expect(first).toHaveBeenCalledTimes(1);
    resolveFirst('saved');
    await expect(firstRun).resolves.toBe('saved');
    await expect(guard(async () => 'next')).resolves.toBe('next');
  });
});
