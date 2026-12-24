import type {
  CreateGoalInput,
  CheckIn,
  GoalSummary,
  UserPublic,
} from '@goaly/shared';
import type { EndpointInput, EndpointName, EndpointResult, EndpointTransport } from './contracts.js';
import { createEndpointClientError } from './errors.js';

export interface MockAdapterOptions {
  failEndpoint?: EndpointName;
}

const SYNTHETIC_USER: UserPublic = {
  id: '00000000-0000-4000-8000-000000000001',
  telegram_id: 900000001,
  first_name: 'Demo User',
  username: 'goaly_demo',
  language_code: 'en',
  timezone: 'Asia/Tashkent',
  reminder_enabled: true,
  reminder_time_local: '09:00',
  weekly_summary_enabled: true,
  weekly_summary_weekday: 7,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

const SYNTHETIC_GOAL: GoalSummary = {
  id: '00000000-0000-4000-8000-000000000101',
  user_id: SYNTHETIC_USER.id,
  title: 'Read 12 books',
  description: 'A synthetic demo goal.',
  goal_type: 'reading',
  metric_mode: 'cumulative',
  metric_direction: 'increase',
  status: 'active',
  priority: 'medium',
  unit: 'pages',
  start_value: 0,
  target_value: 1200,
  current_value: 420,
  start_date: '2026-01-01',
  deadline_date: '2026-12-31',
  planning_mode: 'rule-based',
  planning_config: {},
  completed_at: null,
  deleted_at: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  progress_percent: 35,
  pace_status: 'on_track',
  days_remaining: 7,
  active_task_count: 1,
};

const SYNTHETIC_TODAY = {
  date: '2026-12-24',
  timezone: SYNTHETIC_USER.timezone,
  summary: { total: 1, completed: 0, remaining: 1 },
  items: [
    {
      id: '00000000-0000-4000-8000-000000000201',
      goal_id: SYNTHETIC_GOAL.id,
      goal_title: SYNTHETIC_GOAL.title,
      title: 'Read 20 pages',
      recurrence_type: 'daily' as const,
      progress_mode: 'cumulative' as const,
      target_amount: 20,
      unit: 'pages',
      due_date: null,
      is_overdue: false,
      today_check_ins: [],
      today_total_delta: 0,
    },
  ],
};
const SYNTHETIC_STATS = {
  timezone: SYNTHETIC_USER.timezone,
  active_goals_count: 1,
  completed_goals_count: 0,
  today: { completed: 0, total: 1, completion_rate: 0 },
  streak: { current_days: 3, longest_days: 5, done_days: 5, partial_days: 1 },
  goals_pace_breakdown: { ahead: 0, on_track: 1, behind: 0 },
  daily_series: [
    { date: '2026-12-22', completed_tasks: 1, partial_tasks: 0, skipped_tasks: 0 },
    { date: '2026-12-23', completed_tasks: 1, partial_tasks: 0, skipped_tasks: 0 },
    { date: '2026-12-24', completed_tasks: 0, partial_tasks: 0, skipped_tasks: 0 },
  ],
};

const SYNTHETIC_MILESTONE = {
  id: '00000000-0000-4000-8000-000000000111',
  user_id: SYNTHETIC_USER.id,
  goal_id: SYNTHETIC_GOAL.id,
  title: 'Birinchi 5 ta kitob',
  sort_order: 0,
  target_value: 500,
  target_date: '2026-06-30',
  status: 'pending' as const,
  completed_at: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

export function createMockAdapter(options: MockAdapterOptions = {}): EndpointTransport {
  let currentUser: UserPublic = { ...SYNTHETIC_USER };
  let goals: GoalSummary[] = [SYNTHETIC_GOAL];
  let todayCheckIns: CheckIn[] = [];
  let nextId = 102;
  const now = '2026-01-01T00:00:00.000Z';
  return {
    async call<Name extends EndpointName>(
      name: Name,
      input: EndpointInput<Name>,
    ): Promise<EndpointResult<Name>> {
      if (options.failEndpoint === name) {
        throw createEndpointClientError('endpoint', `Synthetic ${name} failure.`, {
          type: 'ENDPOINT_ERROR',
          code: 'MOCK_ERROR',
          parameters: { code: 'MOCK_ERROR' },
        });
      }

      if (name === 'listGoals') {
        const query = input as EndpointInput<'listGoals'>;
        return { items: goals.slice(0, Number(query.limit ?? 20)), next_cursor: null } as unknown as EndpointResult<Name>;
      }
      if (name === 'createGoal') {
        const data = input as CreateGoalInput;
        const id = `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`;
        const goal = {
          id,
          user_id: SYNTHETIC_USER.id,
          title: data.title,
          description: data.description ?? null,
          goal_type: data.goal_type,
          metric_mode: data.metric_mode,
          metric_direction: data.metric_direction,
          status: 'active' as const,
          priority: data.priority ?? 'medium',
          unit: data.unit,
          start_value: data.start_value,
          target_value: data.target_value,
          current_value: data.start_value,
          start_date: data.start_date,
          deadline_date: data.deadline_date,
          planning_mode: data.planning_mode ?? 'rule-based',
          planning_config: data.planning_config ?? {},
          completed_at: null,
          deleted_at: null,
          created_at: now,
          updated_at: now,
        };
        const summary: GoalSummary = {
          ...goal,
          progress_percent: 0,
          pace_status: 'on_track',
          days_remaining: 0,
          active_task_count: 0,
        };
        goals = [summary, ...goals];
        return { goal, milestones: [], tasks: [], notices: [] } as unknown as EndpointResult<Name>;
      }
      if (name === 'getGoal') {
        const { goal_id } = input as EndpointInput<'getGoal'>;
        const goal = goals.find((item) => item.id === goal_id);
        if (!goal) throw createEndpointClientError('endpoint', 'Maqsad topilmadi', { type: 'ENDPOINT_ERROR', code: 'NOT_FOUND' });
        return {
          goal,
          milestones: goal.id === SYNTHETIC_GOAL.id ? [SYNTHETIC_MILESTONE] : [],
          tasks: [],
          recent_check_ins: todayCheckIns.filter((item) => item.goal_id === goal.id).slice(-50).reverse(),
          metrics: { progress_percent: goal.progress_percent, pace_status: goal.pace_status, days_remaining: goal.days_remaining, required_daily_rate: null, current_daily_rate: null, streak_days: 0 },
        } as unknown as EndpointResult<Name>;
      }
      if (name === 'getTodayTasks') {
        const query = input as EndpointInput<'getTodayTasks'>;
        const date = query.date ?? SYNTHETIC_TODAY.date;
        const task = SYNTHETIC_TODAY.items[0]!;
        const checkIns = todayCheckIns.filter((item) => item.task_id === task.id && item.occurred_on === date);
        const totalDelta = checkIns.reduce((sum, item) => sum + (item.value_delta ?? 0), 0);
        const hasAction = checkIns.some((item) => item.status === 'done' || item.status === 'partial');
        const completed = hasAction && (task.progress_mode !== 'cumulative' || task.target_amount === null || totalDelta >= task.target_amount);
        return {
          ...SYNTHETIC_TODAY,
          date,
          summary: { total: 1, completed: completed ? 1 : 0, remaining: completed ? 0 : 1 },
          items: [{ ...task, today_check_ins: checkIns, today_total_delta: totalDelta }],
        } as unknown as EndpointResult<Name>;
      }
      if (name === 'createCheckIn') {
        const data = input as EndpointInput<'createCheckIn'>;
        const goal = goals.find((item) => item.id === data.goal_id);
        if (!goal) throw createEndpointClientError('endpoint', 'Maqsad topilmadi', { type: 'ENDPOINT_ERROR', code: 'NOT_FOUND' });
        const taskId = data.task_id ?? null;
        const task = taskId === SYNTHETIC_TODAY.items[0]!.id ? SYNTHETIC_TODAY.items[0] : undefined;
        if (taskId && !task) throw createEndpointClientError('endpoint', 'Vazifa topilmadi', { type: 'ENDPOINT_ERROR', code: 'NOT_FOUND' });
        if (task && task.goal_id !== goal.id) throw createEndpointClientError('endpoint', 'Vazifa topilmadi', { type: 'ENDPOINT_ERROR', code: 'NOT_FOUND' });
        const previous = todayCheckIns.find((item) => item.idempotency_key === data.idempotency_key);
        if (previous) {
          return {
            check_in: previous,
            goal_progress: {
              goal_id: goal.id,
              current_value: goal.current_value,
              target_value: goal.target_value,
              progress_percent: goal.progress_percent,
              pace_status: goal.pace_status,
              goal_completed: goal.current_value >= goal.target_value,
            },
            idempotent_replay: true,
          } as unknown as EndpointResult<Name>;
        }
        const checkIn: CheckIn = {
          id: `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`,
          user_id: SYNTHETIC_USER.id,
          goal_id: goal.id,
          task_id: taskId,
          task_title_snapshot: task?.title ?? null,
          entry_type: task?.progress_mode ?? goal.metric_mode,
          occurred_on: data.occurred_on,
          status: data.status,
          value_delta: data.value_delta ?? null,
          recorded_value: data.recorded_value ?? null,
          note: data.note ?? null,
          idempotency_key: data.idempotency_key,
          voided_at: null,
          created_at: now,
          updated_at: now,
        };
        todayCheckIns = [...todayCheckIns, checkIn];
        const currentValue = checkIn.recorded_value ?? goal.current_value + (checkIn.value_delta ?? 0);
        goals = goals.map((item) => item.id === goal.id
          ? { ...item, current_value: currentValue, progress_percent: Math.min(100, Math.round((currentValue / Math.max(1, item.target_value)) * 100)), updated_at: now }
          : item);
        return {
          check_in: checkIn,
          goal_progress: {
            goal_id: goal.id,
            current_value: currentValue,
            target_value: goal.target_value,
            progress_percent: Math.min(100, Math.round((currentValue / Math.max(1, goal.target_value)) * 100)),
            pace_status: goal.pace_status,
            goal_completed: currentValue >= goal.target_value,
          },
          idempotent_replay: false,
        } as unknown as EndpointResult<Name>;
      }
      if (name === 'getStats') {
        const query = input as EndpointInput<'getStats'>;
        const days = query.range === '7d' ? 7 : query.range === '90d' ? 90 : 30;
        const finalDate = new Date(`${SYNTHETIC_TODAY.date}T00:00:00.000Z`);
        const dailySeries = Array.from({ length: days }, (_, index) => {
          const date = new Date(finalDate);
          date.setUTCDate(finalDate.getUTCDate() - (days - index - 1));
          const dateLabel = date.toISOString().slice(0, 10);
          const dayIndex = Math.floor(date.getTime() / 86_400_000);
          const checkIns = todayCheckIns.filter((item) => item.occurred_on === dateLabel);
          const seeded = dateLabel === SYNTHETIC_TODAY.date ? [] : [{ completed_tasks: dayIndex % 6 === 0 ? 1 : 0, partial_tasks: dayIndex % 9 === 0 ? 1 : 0, skipped_tasks: dayIndex % 11 === 0 ? 1 : 0 }];
          return {
            date: dateLabel,
            completed_tasks: checkIns.length ? checkIns.filter((item) => item.status === 'done').length : seeded[0]?.completed_tasks ?? 0,
            partial_tasks: checkIns.length ? checkIns.filter((item) => item.status === 'partial').length : seeded[0]?.partial_tasks ?? 0,
            skipped_tasks: checkIns.length ? checkIns.filter((item) => item.status === 'skipped').length : seeded[0]?.skipped_tasks ?? 0,
          };
        });
        const todaysCheckIns = todayCheckIns.filter((item) => item.occurred_on === SYNTHETIC_TODAY.date);
        const taskHasAction = todaysCheckIns.some((item) => item.task_id === SYNTHETIC_TODAY.items[0]!.id && (item.status === 'done' || item.status === 'partial'));
        const taskDelta = todaysCheckIns.filter((item) => item.task_id === SYNTHETIC_TODAY.items[0]!.id).reduce((sum, item) => sum + (item.value_delta ?? 0), 0);
        const todayCompleted = taskHasAction && taskDelta >= (SYNTHETIC_TODAY.items[0]!.target_amount ?? 0) ? 1 : 0;
        return {
          ...SYNTHETIC_STATS,
          active_goals_count: goals.filter((item) => item.status === 'active').length,
          completed_goals_count: goals.filter((item) => item.status === 'completed').length,
          today: { completed: todayCompleted, total: 1, completion_rate: todayCompleted ? 100 : 0 },
          goals_pace_breakdown: {
            ahead: goals.filter((item) => item.status === 'active' && item.pace_status === 'ahead').length,
            on_track: goals.filter((item) => item.status === 'active' && item.pace_status === 'on_track').length,
            behind: goals.filter((item) => item.status === 'active' && item.pace_status === 'behind').length,
          },
          daily_series: dailySeries,
        } as unknown as EndpointResult<Name>;
      }
      if (name === 'updateGoal') {
        const { goal_id, ...patch } = input as EndpointInput<'updateGoal'>;
        let updated: GoalSummary | undefined;
        goals = goals.map((goal) => {
          if (goal.id !== goal_id) return goal;
          updated = { ...goal, ...patch, updated_at: now };
          return updated;
        });
        if (!updated) throw createEndpointClientError('endpoint', 'Maqsad topilmadi', { type: 'ENDPOINT_ERROR', code: 'NOT_FOUND' });
        return { goal: updated, recalculated: false } as unknown as EndpointResult<Name>;
      }
      if (name === 'deleteGoal') {
        const { goal_id } = input as EndpointInput<'deleteGoal'>;
        const existing = goals.find((goal) => goal.id === goal_id);
        if (!existing) throw createEndpointClientError('endpoint', 'Maqsad topilmadi', { type: 'ENDPOINT_ERROR', code: 'NOT_FOUND' });
        goals = goals.filter((goal) => goal.id !== goal_id);
        return { id: goal_id, status: 'archived', deleted_at: now } as EndpointResult<Name>;
      }
      if (name === 'getProfile') {
        return { user: currentUser } as EndpointResult<Name>;
      }
      if (name === 'updateSettings') {
        currentUser = {
          ...currentUser,
          ...(input as EndpointInput<'updateSettings'>),
          updated_at: '2026-12-24T00:00:00.000Z',
        };
        return { user: currentUser } as EndpointResult<Name>;
      }
      throw createEndpointClientError('unknown', `Unknown mock endpoint: ${String(name)}.`);
    },
  };
}
