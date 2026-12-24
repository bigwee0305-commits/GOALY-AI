import type { GoalSummary, UserPublic } from '@goaly/shared';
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

const SYNTHETIC_PROFILE = { user: SYNTHETIC_USER };
const SYNTHETIC_GOALS = { items: [SYNTHETIC_GOAL], next_cursor: null };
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

const MOCK_RESULTS = {
  getProfile: SYNTHETIC_PROFILE,
  listGoals: SYNTHETIC_GOALS,
  getTodayTasks: SYNTHETIC_TODAY,
  getStats: SYNTHETIC_STATS,
} satisfies { [Name in EndpointName]: EndpointResult<Name> };

export function createMockAdapter(options: MockAdapterOptions = {}): EndpointTransport {
  return {
    async call<Name extends EndpointName>(
      name: Name,
      _input: EndpointInput<Name>,
    ): Promise<EndpointResult<Name>> {
      if (options.failEndpoint === name) {
        throw createEndpointClientError('endpoint', `Synthetic ${name} failure.`, {
          type: 'ENDPOINT_ERROR',
          code: 'MOCK_ERROR',
          parameters: { code: 'MOCK_ERROR' },
        });
      }

      if (!Object.hasOwn(MOCK_RESULTS, name)) {
        throw createEndpointClientError('unknown', `Unknown mock endpoint: ${String(name)}.`);
      }

      return MOCK_RESULTS[name] as EndpointResult<Name>;
    },
  };
}
