import { describe, expect, it } from 'vitest';
import type { GoalSummary, StatsOverviewResponse, TodayTaskItem, TodayTasksResponse } from '@goaly/shared';
import {
  buildCategoryProgress,
  buildTaskCheckInPayload,
  buildWeeklyOverview,
  canOneTapCompleteTask,
  computeDailyProgress,
  computeHeroRings,
  createIdempotencyKey,
  formatCompactDeadline,
  formatDaysRemaining,
  formatUzbekDate,
  getHomeViewState,
  getLocalIsoDate,
  getRemainingTaskAmount,
  getStreakBadgeLabel,
  getTimeGreeting,
  selectActiveGoals,
} from './home-model.js';

function makeGoal(overrides: Partial<GoalSummary> = {}): GoalSummary {
  return {
    id: '00000000-0000-4000-8000-000000000101',
    user_id: '00000000-0000-4000-8000-000000000001',
    title: 'Kitob o‘qish',
    description: null,
    goal_type: 'reading',
    metric_mode: 'cumulative',
    metric_direction: 'increase',
    status: 'active',
    priority: 'medium',
    unit: 'sahifa',
    start_value: 0,
    target_value: 1000,
    current_value: 350,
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
    days_remaining: 10,
    active_task_count: 1,
    ...overrides,
  };
}

function makeTask(overrides: Partial<TodayTaskItem> = {}): TodayTaskItem {
  return {
    id: '00000000-0000-4000-8000-000000000201',
    goal_id: '00000000-0000-4000-8000-000000000101',
    goal_title: 'Kitob o‘qish',
    title: '20 sahifa o‘qish',
    recurrence_type: 'daily',
    progress_mode: 'cumulative',
    target_amount: 20,
    unit: 'sahifa',
    due_date: null,
    is_overdue: false,
    today_check_ins: [],
    today_total_delta: 0,
    ...overrides,
  };
}

const baseToday: TodayTasksResponse = {
  date: '2026-12-24',
  timezone: 'Asia/Tashkent',
  summary: { total: 4, completed: 3, remaining: 1 },
  items: [makeTask()],
};

const baseStats: StatsOverviewResponse = {
  timezone: 'Asia/Tashkent',
  active_goals_count: 2,
  completed_goals_count: 1,
  today: { completed: 3, total: 4, completion_rate: 75 },
  streak: { current_days: 4, longest_days: 9, done_days: 12, partial_days: 3 },
  goals_pace_breakdown: { ahead: 1, on_track: 1, behind: 0 },
  daily_series: [
    { date: '2026-12-18', completed_tasks: 1, partial_tasks: 0, skipped_tasks: 0 },
    { date: '2026-12-19', completed_tasks: 0, partial_tasks: 1, skipped_tasks: 0 },
    { date: '2026-12-20', completed_tasks: 0, partial_tasks: 0, skipped_tasks: 1 },
    { date: '2026-12-21', completed_tasks: 2, partial_tasks: 1, skipped_tasks: 0 },
    { date: '2026-12-22', completed_tasks: 1, partial_tasks: 0, skipped_tasks: 0 },
    { date: '2026-12-23', completed_tasks: 0, partial_tasks: 0, skipped_tasks: 0 },
    { date: '2026-12-24', completed_tasks: 3, partial_tasks: 0, skipped_tasks: 0 },
  ],
};

describe('Home Dashboard model', () => {
  it('resolves loading, error, and ready view states without hiding cached data during refreshes', () => {
    const data = { todayTasks: baseToday, goals: [makeGoal()], stats: baseStats };
    expect(getHomeViewState(true, '', null)).toBe('loading');
    expect(getHomeViewState(false, 'Xato', null)).toBe('error');
    expect(getHomeViewState(false, '', data)).toBe('ready');
    expect(getHomeViewState(true, '', data)).toBe('ready');
    expect(getHomeViewState(false, 'Yangilash xatosi', data)).toBe('ready');
  });

  it('computes timezone-aware Uzbek greetings and local ISO dates', () => {
    // 03:00 UTC = 08:00 Asia/Tashkent -> morning
    expect(getTimeGreeting('Asia/Tashkent', new Date('2026-12-25T03:00:00.000Z'))).toBe('Xayrli tong');
    // 09:00 UTC = 14:00 Asia/Tashkent -> afternoon
    expect(getTimeGreeting('Asia/Tashkent', new Date('2026-12-25T09:00:00.000Z'))).toBe('Xayrli kun');
    // 14:00 UTC = 19:00 Asia/Tashkent -> evening
    expect(getTimeGreeting('Asia/Tashkent', new Date('2026-12-25T14:00:00.000Z'))).toBe('Xayrli kech');
    // 19:30 UTC = 00:30 next day Asia/Tashkent -> night
    expect(getTimeGreeting('Asia/Tashkent', new Date('2026-12-25T19:30:00.000Z'))).toBe('Xayrli tun');
    expect(getLocalIsoDate('Asia/Tashkent', new Date('2026-12-25T19:30:00.000Z'))).toBe('2026-12-26');
  });

  it('formats Uzbek full dates, compact deadlines, and days remaining', () => {
    expect(formatUzbekDate('2026-12-24')).toBe('Payshanba, 24-dekabr 2026');
    expect(formatUzbekDate('2026-12-25')).toBe('Juma, 25-dekabr 2026');
    expect(formatCompactDeadline('2026-12-31')).toBe('31-dek 2026');
    expect(formatDaysRemaining(-2)).toBe('2 kun kechikdi');
    expect(formatDaysRemaining(0)).toBe('Muddat bugun');
    expect(formatDaysRemaining(1)).toBe('1 kun qoldi');
    expect(formatDaysRemaining(7)).toBe('7 kun qoldi');
  });

  it('computes daily overall progress accurately from real summary data', () => {
    expect(computeDailyProgress(baseToday, baseStats)).toEqual({
      completed: 3,
      total: 4,
      remaining: 1,
      percent: 75,
      allDone: false,
    });

    expect(
      computeDailyProgress({
        ...baseToday,
        summary: { total: 2, completed: 2, remaining: 0 },
      }),
    ).toEqual({
      completed: 2,
      total: 2,
      remaining: 0,
      percent: 100,
      allDone: true,
    });

    expect(
      computeDailyProgress(
        { ...baseToday, summary: { total: 0, completed: 0, remaining: 0 }, items: [] },
        { ...baseStats, today: { completed: 0, total: 0, completion_rate: 0 } },
      ),
    ).toEqual({
      completed: 0,
      total: 0,
      remaining: 0,
      percent: 0,
      allDone: false,
    });
  });

  it('filters active goals and sorts by soonest deadline then priority', () => {
    const goals = [
      makeGoal({ id: 'g-paused', status: 'paused', days_remaining: 1 }),
      makeGoal({ id: 'g-completed', status: 'completed', days_remaining: 0 }),
      makeGoal({ id: 'g-later', status: 'active', days_remaining: 20, priority: 'high' }),
      makeGoal({ id: 'g-soon-low', status: 'active', days_remaining: 5, priority: 'low' }),
      makeGoal({ id: 'g-soon-high', status: 'active', days_remaining: 5, priority: 'high' }),
    ];

    expect(selectActiveGoals(goals).map((goal) => goal.id)).toEqual([
      'g-soon-high',
      'g-soon-low',
      'g-later',
    ]);
  });

  it('builds a 7-day weekly overview with Uzbek weekdays, active days, and totals', () => {
    const weekly = buildWeeklyOverview(baseStats.daily_series, '2026-12-24');
    expect(weekly.days).toHaveLength(7);
    expect(weekly.days.at(-1)).toMatchObject({
      date: '2026-12-24',
      weekdayShort: 'Pa',
      completed: 3,
      isToday: true,
    });
    expect(weekly.maximum).toBe(3);
    expect(weekly.activeDays).toBe(5);
    expect(weekly.totalCompleted).toBe(7);
    expect(weekly.totalPartial).toBe(2);
    expect(weekly.totalSkipped).toBe(1);
    expect(weekly.totalActions).toBe(10);
  });

  it('validates task check-in payloads across habit, cumulative, and measurement modes', () => {
    const key = createIdempotencyKey();
    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);

    const cumulativeTask = makeTask({ target_amount: 20, today_total_delta: 5 });
    expect(getRemainingTaskAmount(cumulativeTask)).toBe(15);
    expect(canOneTapCompleteTask(cumulativeTask)).toBe(true);

    const oneTapCumulative = buildTaskCheckInPayload({
      task: cumulativeTask,
      status: 'done',
      occurredOn: '2026-12-24',
      idempotencyKey: key,
    });
    expect(oneTapCumulative).toEqual({
      ok: true,
      data: {
        task_id: cumulativeTask.id,
        status: 'done',
        value_delta: 15,
        recorded_value: null,
        note: null,
        occurred_on: '2026-12-24',
        idempotency_key: key,
      },
    });

    const invalidCumulative = buildTaskCheckInPayload({
      task: cumulativeTask,
      status: 'done',
      occurredOn: '2026-12-24',
      rawValue: '0',
      idempotencyKey: key,
    });
    expect(invalidCumulative.ok).toBe(false);

    const habitTask = makeTask({ progress_mode: 'habit', target_amount: null, unit: null });
    expect(canOneTapCompleteTask(habitTask)).toBe(true);
    expect(
      buildTaskCheckInPayload({
        task: habitTask,
        status: 'done',
        occurredOn: '2026-12-24',
        idempotencyKey: key,
      }),
    ).toMatchObject({
      ok: true,
      data: { status: 'done', value_delta: null, recorded_value: null },
    });

    const measurementTask = makeTask({ progress_mode: 'measurement', target_amount: null, unit: 'kg' });
    expect(canOneTapCompleteTask(measurementTask)).toBe(false);
    expect(
      buildTaskCheckInPayload({
        task: measurementTask,
        status: 'done',
        occurredOn: '2026-12-24',
        rawValue: '72.4',
        idempotencyKey: key,
      }),
    ).toMatchObject({
      ok: true,
      data: { status: 'done', value_delta: null, recorded_value: 72.4 },
    });

    expect(
      buildTaskCheckInPayload({
        task: measurementTask,
        status: 'skipped',
        occurredOn: '2026-12-24',
        idempotencyKey: key,
      }),
    ).toMatchObject({
      ok: true,
      data: { status: 'skipped', value_delta: null, recorded_value: null },
    });
  });

  it('derives honest streak badge labels from real streak counts', () => {
    expect(getStreakBadgeLabel(0)).toEqual({ label: 'Boshlashga tayyor', tone: 'neutral' });
    expect(getStreakBadgeLabel(3)).toEqual({ label: 'Davom etmoqda', tone: 'accent' });
    expect(getStreakBadgeLabel(10)).toEqual({ label: 'Barqaror ritm', tone: 'success' });
  });

  it('aggregates real goal category progress and multi-layer hero ring percentages', () => {
    const goals = [
      makeGoal({ id: 'g1', goal_type: 'reading', progress_percent: 40 }),
      makeGoal({ id: 'g2', goal_type: 'reading', progress_percent: 80 }),
      makeGoal({ id: 'g3', goal_type: 'running', progress_percent: 50 }),
      makeGoal({ id: 'g4', goal_type: 'business', status: 'archived', progress_percent: 100 }),
    ];

    expect(buildCategoryProgress(goals)).toEqual([
      { goalType: 'reading', label: 'O‘qish', accent: 'purple', percent: 60, goalCount: 2 },
      { goalType: 'running', label: 'Yugurish', accent: 'cyan', percent: 50, goalCount: 1 },
    ]);
    expect(buildCategoryProgress([])).toEqual([]);

    const active = selectActiveGoals(goals);
    const daily = computeDailyProgress(baseToday, baseStats);
    const weekly = buildWeeklyOverview(baseStats.daily_series, '2026-12-24');

    expect(computeHeroRings(active, daily, weekly)).toEqual({
      overallPercent: 57,
      todayPercent: 75,
      weeklyPercent: 71,
    });

    expect(
      computeHeroRings(
        [],
        { completed: 0, total: 0, remaining: 0, percent: 0, allDone: false },
        buildWeeklyOverview([], '2026-12-24'),
      ),
    ).toEqual({
      overallPercent: 0,
      todayPercent: 0,
      weeklyPercent: 0,
    });
  });
});
