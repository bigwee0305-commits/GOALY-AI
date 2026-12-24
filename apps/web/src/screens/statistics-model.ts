import type { GoalSummary, StatsOverviewResponse, StatsRange } from '@goaly/shared';

export const STATISTICS_PERIODS: ReadonlyArray<{ value: StatsRange; label: string }> = [
  { value: '7d', label: '7 kun' },
  { value: '30d', label: '30 kun' },
  { value: '90d', label: '90 kun' },
];

export type StatisticsViewState = 'loading' | 'error' | 'empty' | 'ready';

export function getStatisticsViewState(
  loading: boolean,
  error: string,
  stats: StatsOverviewResponse | null,
  goals: readonly GoalSummary[],
): StatisticsViewState {
  if (loading) return 'loading';
  if (error || !stats) return 'error';
  const activity = stats.daily_series.reduce(
    (sum, item) => sum + item.completed_tasks + item.partial_tasks + item.skipped_tasks,
    0,
  );
  return activity === 0 && goals.length === 0 ? 'empty' : 'ready';
}

export function formatPercent(value: number): string {
  return `${new Intl.NumberFormat('uz-UZ', { maximumFractionDigits: 1 }).format(value)}%`;
}

export function getDailyActivityTotal(stats: StatsOverviewResponse): number {
  return stats.daily_series.reduce(
    (sum, item) => sum + item.completed_tasks + item.partial_tasks + item.skipped_tasks,
    0,
  );
}

export function getDailyActivityMaximum(stats: StatsOverviewResponse): number {
  return Math.max(1, ...stats.daily_series.map(
    (item) => item.completed_tasks + item.partial_tasks + item.skipped_tasks,
  ));
}
