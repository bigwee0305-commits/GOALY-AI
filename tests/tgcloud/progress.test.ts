import { describe, expect, it } from 'vitest';
import {
  computeGoalMetrics,
  computeStreak,
  deriveCurrentValueX100,
} from '../../tgcloud/lib/domain/progress.js';

describe('tgcloud/lib/domain/progress.js — progress, pace, target band, and streak', () => {
  it('derives cumulative increase/decrease, measurement tie-break, and habit values accurately', () => {
    const debtGoal = {
      metric_mode: 'cumulative',
      metric_direction: 'decrease',
      start_value_x100: 500000, // 5000
      target_value_x100: 0,
      current_value_x100: 500000,
      start_date: '2026-12-01',
      deadline_date: '2026-12-31',
    };
    const debtCheckIns = [
      { id: '1', entry_type: 'cumulative', status: 'done', value_delta_x100: 150000, occurred_on: '2026-12-05', created_at: '2026-12-05T10:00:00.000Z', voided_at: null },
      { id: '2', entry_type: 'cumulative', status: 'partial', value_delta_x100: 100000, occurred_on: '2026-12-10', created_at: '2026-12-10T10:00:00.000Z', voided_at: null },
      { id: '3', entry_type: 'cumulative', status: 'done', value_delta_x100: 99999, occurred_on: '2026-12-11', created_at: '2026-12-11T10:00:00.000Z', voided_at: '2026-12-11T11:00:00.000Z' },
    ];
    expect(deriveCurrentValueX100(debtGoal, debtCheckIns)).toBe(250000);

    const metrics = computeGoalMetrics({
      goal: debtGoal,
      checkIns: debtCheckIns,
      asOfDate: '2026-12-15',
      useLiveCurrentValue: true,
    });
    expect(metrics.current_value).toBe(2500);
    expect(metrics.progress_percent).toBe(50);
    expect(metrics.pace_status).toBe('on_track');

    // Measurement latest tie-break by occurred_on DESC, created_at DESC, id DESC
    const weightGoal = {
      metric_mode: 'measurement',
      metric_direction: 'maintain',
      start_value_x100: 7500,
      target_value_x100: 7500,
      current_value_x100: 7500,
      planning_config: { tolerance: 1 },
      start_date: '2026-12-01',
      deadline_date: '2026-12-31',
    };
    const measCheckIns = [
      { id: 'a', entry_type: 'measurement', status: 'done', recorded_value_x100: 7580, occurred_on: '2026-12-10', created_at: '2026-12-10T08:00:00.000Z', voided_at: null },
      { id: 'b', entry_type: 'measurement', status: 'done', recorded_value_x100: 7650, occurred_on: '2026-12-10', created_at: '2026-12-10T09:00:00.000Z', voided_at: null },
    ];
    expect(deriveCurrentValueX100(weightGoal, measCheckIns)).toBe(7650);
    const maintainMetrics = computeGoalMetrics({
      goal: weightGoal,
      checkIns: measCheckIns,
      asOfDate: '2026-12-15',
      useLiveCurrentValue: true,
    });
    expect(maintainMetrics.in_target_band).toBe(false);
    expect(maintainMetrics.pace_status).toBe('behind');
    expect(maintainMetrics.goal_completed).toBe(false);
  });

  it('computes habit streak with daily priority done > partial > skipped and Variant A default', () => {
    const checkIns = [
      // Same day multiple check-ins: skipped + partial + done -> counts once as done
      { occurred_on: '2026-12-21', status: 'skipped', voided_at: null },
      { occurred_on: '2026-12-21', status: 'partial', voided_at: null },
      { occurred_on: '2026-12-21', status: 'done', voided_at: null },
      { occurred_on: '2026-12-22', status: 'partial', voided_at: null },
      { occurred_on: '2026-12-23', status: 'done', voided_at: null },
      // Voided check-in ignored
      { occurred_on: '2026-12-24', status: 'done', voided_at: '2026-12-24T10:00:00.000Z' },
    ];

    // On Dec 24 (yesterday Dec 23 active -> grace keeps streak alive!)
    const variantA = computeStreak(checkIns, '2026-12-24');
    expect(variantA).toEqual({
      current_days: 3,
      longest_days: 3,
      done_days: 2,
      partial_days: 1,
    });

    // If strict policy enabled (partialCountsForStreak: false), Dec 22 breaks streak
    const variantB = computeStreak(checkIns, '2026-12-24', {
      partialCountsForProgress: true,
      partialCountsForStreak: false,
    });
    expect(variantB).toEqual({
      current_days: 1,
      longest_days: 1,
      done_days: 2,
      partial_days: 1,
    });

    // Two days later (Dec 25) with no new check-in -> current streak resets to 0, longest remains 3
    const expired = computeStreak(checkIns, '2026-12-25');
    expect(expired.current_days).toBe(0);
    expect(expired.longest_days).toBe(3);
  });
});
