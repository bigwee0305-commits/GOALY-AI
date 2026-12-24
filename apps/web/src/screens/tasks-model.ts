import type { TodayTaskItem } from '@goaly/shared';

export type TasksViewState = 'loading' | 'error' | 'empty' | 'ready';
export type TodayTaskState = 'completed' | 'skipped' | 'pending';

export function getTasksViewState(loading: boolean, error: string, count: number): TasksViewState {
  if (loading) return 'loading';
  if (error) return 'error';
  return count === 0 ? 'empty' : 'ready';
}

export function isTaskComplete(task: TodayTaskItem): boolean {
  const hasProgress = task.today_check_ins.some((item) => item.status === 'done' || item.status === 'partial');
  if (!hasProgress) return false;
  return task.progress_mode !== 'cumulative' || task.target_amount === null || task.today_total_delta >= task.target_amount;
}

export function getTodayTaskState(task: TodayTaskItem): TodayTaskState {
  if (isTaskComplete(task)) return 'completed';
  if (task.today_check_ins.some((item) => item.status === 'skipped')) return 'skipped';
  return 'pending';
}
