import { describe, expect, it } from 'vitest';
import type { GoalSummary, StatsOverviewResponse } from '@goaly/shared';
import {
  buildFullAnalyticsReport,
  formatPercent,
  getDailyActivityMaximum,
  getDailyActivityTotal,
  getStatisticsViewState,
  STATISTICS_PERIODS,
} from './statistics-model.js';

const emptyStats: StatsOverviewResponse = {
  timezone: 'Asia/Tashkent',
  active_goals_count: 0,
  completed_goals_count: 0,
  today: { completed: 0, total: 0, completion_rate: 0 },
  streak: { current_days: 0, longest_days: 0, done_days: 0, partial_days: 0 },
  goals_pace_breakdown: { ahead: 0, on_track: 0, behind: 0 },
  daily_series: [
    { date: '2026-12-23', completed_tasks: 2, partial_tasks: 1, skipped_tasks: 0 },
    { date: '2026-12-24', completed_tasks: 0, partial_tasks: 0, skipped_tasks: 1 },
  ],
};

const richStats: StatsOverviewResponse = {
  timezone: 'Asia/Tashkent',
  active_goals_count: 2,
  completed_goals_count: 1,
  today: { completed: 3, total: 4, completion_rate: 75 },
  streak: { current_days: 6, longest_days: 14, done_days: 18, partial_days: 3 },
  goals_pace_breakdown: { ahead: 1, on_track: 0, behind: 1 },
  daily_series: [
    { date: '2026-12-19', completed_tasks: 4, partial_tasks: 0, skipped_tasks: 0 },
    { date: '2026-12-20', completed_tasks: 3, partial_tasks: 1, skipped_tasks: 0 },
    { date: '2026-12-21', completed_tasks: 0, partial_tasks: 0, skipped_tasks: 2 },
    { date: '2026-12-22', completed_tasks: 0, partial_tasks: 0, skipped_tasks: 0 },
    { date: '2026-12-23', completed_tasks: 3, partial_tasks: 0, skipped_tasks: 0 },
    { date: '2026-12-24', completed_tasks: 4, partial_tasks: 1, skipped_tasks: 0 },
    { date: '2026-12-25', completed_tasks: 3, partial_tasks: 0, skipped_tasks: 1 },
  ],
};

const sampleGoals: GoalSummary[] = [
  {
    id: '00000000-0000-4000-8000-000000000101',
    user_id: '00000000-0000-4000-8000-000000000001',
    title: 'Kuniga 2 litr suv ichish',
    description: null,
    goal_type: 'custom',
    metric_mode: 'cumulative',
    metric_direction: 'increase',
    status: 'active',
    priority: 'high',
    unit: 'ml',
    start_value: 0,
    target_value: 2000,
    current_value: 1600,
    start_date: '2026-12-01',
    deadline_date: '2026-12-31',
    planning_mode: 'rule-based',
    planning_config: { horizon: 'daily', visual_theme: 'water' },
    completed_at: null,
    deleted_at: null,
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-25T00:00:00.000Z',
    progress_percent: 80,
    pace_status: 'ahead',
    days_remaining: 6,
    active_task_count: 1,
  },
  {
    id: '00000000-0000-4000-8000-000000000102',
    user_id: '00000000-0000-4000-8000-000000000001',
    title: '12 ta kitob o‘qish',
    description: null,
    goal_type: 'reading',
    metric_mode: 'cumulative',
    metric_direction: 'increase',
    status: 'active',
    priority: 'medium',
    unit: 'kitob',
    start_value: 0,
    target_value: 12,
    current_value: 4,
    start_date: '2026-01-01',
    deadline_date: '2026-12-31',
    planning_mode: 'rule-based',
    planning_config: { horizon: 'yearly', visual_theme: 'book' },
    completed_at: null,
    deleted_at: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-12-25T00:00:00.000Z',
    progress_percent: 33,
    pace_status: 'behind',
    days_remaining: 6,
    active_task_count: 1,
  },
];

describe('statistics model', () => {
  it('exposes only the backend-supported periods', () => {
    expect(STATISTICS_PERIODS).toEqual([
      { value: '7d', label: '7 kun' },
      { value: '30d', label: '30 kun' },
      { value: '90d', label: '90 kun' },
    ]);
  });

  it('calculates daily activity totals and a nonzero chart maximum', () => {
    expect(getDailyActivityTotal(emptyStats)).toBe(4);
    expect(getDailyActivityMaximum(emptyStats)).toBe(3);
    expect(getDailyActivityMaximum({ ...emptyStats, daily_series: [] })).toBe(1);
  });

  it('formats backend percentages for Uzbek Latin and maps loading, error, empty, ready states', () => {
    expect(formatPercent(67.25)).toBe('67,3%');
    expect(getStatisticsViewState(true, '', null, [])).toBe('loading');
    expect(getStatisticsViewState(false, 'API xatosi', emptyStats, [])).toBe('error');
    expect(getStatisticsViewState(false, '', { ...emptyStats, daily_series: [] }, [])).toBe('empty');
    expect(getStatisticsViewState(false, '', emptyStats, [])).toBe('ready');
  });

  it('computes deep discipline score, error diagnostics, heatmap, horizons, and achievements', () => {
    const report = buildFullAnalyticsReport(richStats, sampleGoals);

    expect(report.totalDays).toBe(7);
    expect(report.activeDays).toBe(5);
    expect(report.totalCompleted).toBe(17);
    expect(report.totalPartial).toBe(2);
    expect(report.totalSkipped).toBe(3);

    // Error & drop-off diagnostics
    expect(report.diagnostics.zeroActivityDays).toBe(2);
    expect(report.diagnostics.longestZeroGapDays).toBe(2);
    expect(report.diagnostics.atRiskGoals).toHaveLength(1);
    expect(report.diagnostics.atRiskGoals[0]?.goal.id).toBe(sampleGoals[1]!.id);
    expect(report.diagnostics.atRiskGoals[0]?.severity).toBe('high');
    expect(report.diagnostics.weakestDay).not.toBeNull();
    expect(report.diagnostics.strongestDay).not.toBeNull();
    expect(report.diagnostics.correctiveTips.length).toBeGreaterThanOrEqual(2);

    // Discipline score & horizons & achievements
    expect(report.rank.score).toBeGreaterThan(0);
    expect(report.rank.score).toBeLessThanOrEqual(100);
    expect(report.horizons).toHaveLength(5);
    expect(report.horizons.find((h) => h.horizon === 'daily')?.count).toBe(1);
    expect(report.horizons.find((h) => h.horizon === 'yearly')?.behindCount).toBe(1);
    expect(report.achievements.find((a) => a.id === 'streak-14')?.unlocked).toBe(true);
    expect(report.achievements.find((a) => a.id === 'completed-1')?.unlocked).toBe(true);
    expect(report.heatmap).toHaveLength(7);
  });
});
