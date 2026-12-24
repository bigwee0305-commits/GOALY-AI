import { describe, expect, it } from 'vitest';
import type { StatsOverviewResponse } from '@goaly/shared';
import {
  formatPercent,
  getDailyActivityMaximum,
  getDailyActivityTotal,
  getStatisticsViewState,
  STATISTICS_PERIODS,
} from './statistics-model.js';

const emptyStats: StatsOverviewResponse = {
  timezone: 'Asia/Tashkent', active_goals_count: 0, completed_goals_count: 0,
  today: { completed: 0, total: 0, completion_rate: 0 },
  streak: { current_days: 0, longest_days: 0, done_days: 0, partial_days: 0 },
  goals_pace_breakdown: { ahead: 0, on_track: 0, behind: 0 },
  daily_series: [
    { date: '2026-12-23', completed_tasks: 2, partial_tasks: 1, skipped_tasks: 0 },
    { date: '2026-12-24', completed_tasks: 0, partial_tasks: 0, skipped_tasks: 1 },
  ],
};

describe('statistics model', () => {
  it('exposes only the backend-supported periods', () => {
    expect(STATISTICS_PERIODS).toEqual([
      { value: '7d', label: '7 kun' }, { value: '30d', label: '30 kun' }, { value: '90d', label: '90 kun' },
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
});
