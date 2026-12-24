import {
  createCheckInRequestSchema,
  createGoalSchema,
  createMilestoneSchema,
  createModeScopedCheckInSchema,
  createTaskSchema,
  decimalNumberSchema,
  ianaTimeZoneSchema,
  isoDateSchema,
  listGoalsQuerySchema,
  REMINDER_TYPES as SHARED_REMINDER_TYPES,
  resolvedCheckInInputSchema,
  statsOverviewQuerySchema,
  todayTasksQuerySchema,
  updateCheckInRequestSchema,
  updateGoalSchema,
  updateMilestoneSchema,
  updateTaskSchema,
  updateUserSettingsSchema,
  uuidSchema,
} from '@goaly/shared';
import { describe, expect, it } from 'vitest';
import { REMINDER_TYPES as TGCLOUD_REMINDER_TYPES } from '../../tgcloud/lib/constants.js';
import {
  hasAtMostTwoDecimals,
  isValidIanaTimeZone,
  isValidIsoDate,
  isValidUuid,
  validateCheckInForMode,
  validateCreateCheckInRequest,
  validateCreateGoal,
  validateCreateMilestone,
  validateCreateTask,
  validateListGoalsQuery,
  validateStatsOverviewQuery,
  validateTodayTasksQuery,
  validateUpdateCheckInRequest,
  validateUpdateGoal,
  validateUpdateMilestone,
  validateUpdateTask,
  validateUpdateUserSettings,
} from '../../tgcloud/lib/validation.js';

const GOAL_ID = '550e8400-e29b-41d4-a716-446655440000';
const IDEMP_KEY = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

function expectFullParity<T>(
  tgResult: { ok: boolean; data?: T },
  zodResult: { success: boolean; data?: T },
) {
  expect(tgResult.ok).toBe(zodResult.success);
  if (tgResult.ok && zodResult.success) {
    expect(tgResult.data).toEqual(zodResult.data);
  }
}

describe('Validation parity (.ok and .data): @goaly/shared (Zod) vs tgcloud/lib/validation.js (0-dep JS)', () => {
  it('matches on constants, decimal numbers, UUIDs (including nil/max), dates, and IANA timezones (including Etc/GMT)', () => {
    expect([...TGCLOUD_REMINDER_TYPES]).toEqual([...SHARED_REMINDER_TYPES]);

    const numbers = [0, -0, 19.99, 1.13, -12.34, 0.001, 1.005, 1e-7, Number.NaN, Number.POSITIVE_INFINITY, 1_000_000_000_000];
    for (const n of numbers) {
      expect(hasAtMostTwoDecimals(n)).toBe(decimalNumberSchema.safeParse(n).success);
    }

    const uuids = [
      GOAL_ID,
      IDEMP_KEY,
      '00000000-0000-0000-0000-000000000000',
      'ffffffff-ffff-ffff-ffff-ffffffffffff',
      '12345678-1234-9234-8234-1234567890ab',
      '12345678-1234-4234-0234-1234567890ab',
      'not-a-uuid',
      '',
    ];
    for (const u of uuids) {
      expect(isValidUuid(u)).toBe(uuidSchema.safeParse(u).success);
    }

    const dates = ['2024-02-29', '2026-12-24', '2026-02-29', '2026-04-31', '2026-13-01', '24-12-2026', ''];
    for (const d of dates) {
      expect(isValidIsoDate(d)).toBe(isoDateSchema.safeParse(d).success);
    }

    const zones = [
      'Asia/Tashkent',
      'UTC',
      'Etc/UTC',
      'America/New_York',
      '+05:00',
      'UTC+5',
      'Etc/GMT+5',
      'Etc/GMT-5',
      'Etc/GMT0',
      'Etc/GMT',
      'EST',
      'Tashkent',
      'Mars/Olympus',
      '',
      ' ',
    ];
    for (const tz of zones) {
      expect(isValidIanaTimeZone(tz)).toBe(ianaTimeZoneSchema.safeParse(tz).success);
    }
  });

  it('matches .ok and normalized .data on createGoal payloads across all 7 goal types', () => {
    const cases: unknown[] = [
      { title: 'Savings', goal_type: 'savings', metric_mode: 'cumulative', metric_direction: 'increase', unit: 'UZS', start_value: -0, target_value: 12000000, start_date: '2026-12-25', deadline_date: '2027-06-25' },
      { title: 'Debt', description: '   ', goal_type: 'savings', metric_mode: 'cumulative', metric_direction: 'decrease', unit: 'UZS', start_value: 5000000, target_value: 0, start_date: '2026-12-25', deadline_date: '2027-06-25' },
      { title: 'Reading', description: '  Har kun  ', goal_type: 'reading', metric_mode: 'cumulative', metric_direction: 'increase', unit: 'pages', start_value: 0, target_value: 450, start_date: '2026-12-25', deadline_date: '2027-01-25', planning_config: { days_per_week: 6, preferred_weekdays: [1, 2, 3, 4, 5, 6] } },
      { title: 'Weight lose', goal_type: 'weight', metric_mode: 'measurement', metric_direction: 'decrease', unit: 'KG', start_value: 88.5, target_value: 80, start_date: '2026-12-25', deadline_date: '2027-04-25' },
      { title: 'Weight maintain', goal_type: 'weight', metric_mode: 'measurement', metric_direction: 'maintain', unit: 'LB', start_value: 165, target_value: 165, start_date: '2026-12-25', deadline_date: '2027-04-25', planning_config: { tolerance: 1 } },
      { title: 'Language', goal_type: 'language', metric_mode: 'cumulative', metric_direction: 'increase', unit: 'words', start_value: 0, target_value: 600, start_date: '2026-12-25', deadline_date: '2027-03-25' },
      { title: 'Language habit', goal_type: 'language', metric_mode: 'habit', metric_direction: 'increase', unit: 'days', start_value: 0, target_value: 30, start_date: '2026-12-25', deadline_date: '2027-03-25' },
      { title: 'Running', goal_type: 'running', metric_mode: 'measurement', metric_direction: 'increase', unit: 'km', start_value: 2.5, target_value: 10, start_date: '2026-12-25', deadline_date: '2027-03-25' },
      { title: 'Business', goal_type: 'business', metric_mode: 'cumulative', metric_direction: 'increase', unit: 'tasks', start_value: 0, target_value: 12, start_date: '2026-12-25', deadline_date: '2027-03-25' },
      { title: 'Custom same day', goal_type: 'custom', metric_mode: 'cumulative', metric_direction: 'increase', unit: 'hours', start_value: 0, target_value: 5, start_date: '2026-12-25', deadline_date: '2026-12-25' },
      // Invalid cases
      { title: 'Bad date', goal_type: 'custom', metric_mode: 'cumulative', metric_direction: 'increase', unit: 'hours', start_value: 0, target_value: 5, start_date: '2026-12-25', deadline_date: '2026-12-24' },
      { title: 'Maintain non-meas', goal_type: 'custom', metric_mode: 'cumulative', metric_direction: 'maintain', unit: 'pts', start_value: 10, target_value: 10, start_date: '2026-12-25', deadline_date: '2027-01-25' },
      { title: 'Habit float', goal_type: 'custom', metric_mode: 'habit', metric_direction: 'increase', unit: 'days', start_value: 0, target_value: 10.5, start_date: '2026-12-25', deadline_date: '2027-01-25' },
      { title: 'Habit nonzero start', goal_type: 'custom', metric_mode: 'habit', metric_direction: 'increase', unit: 'days', start_value: 1, target_value: 10, start_date: '2026-12-25', deadline_date: '2027-01-25' },
      { title: 'Weight bounds', goal_type: 'weight', metric_mode: 'measurement', metric_direction: 'decrease', unit: 'kg', start_value: 80, target_value: 10, start_date: '2026-12-25', deadline_date: '2027-01-25' },
      { title: 'Config mismatch', goal_type: 'reading', metric_mode: 'cumulative', metric_direction: 'increase', unit: 'pages', start_value: 0, target_value: 200, start_date: '2026-12-25', deadline_date: '2027-01-25', planning_config: { days_per_week: 3, preferred_weekdays: [1, 2] } },
      { title: 'Extra key', goal_type: 'custom', metric_mode: 'cumulative', metric_direction: 'increase', unit: 'pts', start_value: 0, target_value: 10, start_date: '2026-12-25', deadline_date: '2027-01-25', user_id: GOAL_ID },
    ];

    for (const payload of cases) {
      expectFullParity(validateCreateGoal(payload), createGoalSchema.safeParse(payload));
    }
  });

  it('matches .ok and .data on updateGoal, listGoalsQuery, createTask, updateTask, and todayTasksQuery', () => {
    const goalUpdates: unknown[] = [
      {},
      { status: 'paused' },
      { status: 'archived' },
      { description: '   ' },
      { description: null },
      { title: '  Yangi  ', recalculate_plan: true },
    ];
    for (const u of goalUpdates) {
      expectFullParity(validateUpdateGoal(u), updateGoalSchema.safeParse(u));
    }

    const listQueries: unknown[] = [
      {},
      { limit: 25, status: 'active' },
      { limit: '25', status: 'active' },
      { limit: true },
      { limit: false },
      { limit: '' },
      { limit: '25.0' },
      { limit: '1e1' },
      { limit: ' 10 ' },
      { limit: 0 },
      { limit: 100 },
      { limit: null },
    ];
    for (const q of listQueries) {
      expectFullParity(validateListGoalsQuery(q), listGoalsQuerySchema.safeParse(q));
    }

    const tasks: unknown[] = [
      { goal_id: GOAL_ID, title: 'Once', recurrence_type: 'once', due_date: '2026-12-30', target_amount: 1, progress_mode: 'cumulative' },
      { goal_id: GOAL_ID, title: 'Daily', recurrence_type: 'daily', target_amount: 10, progress_mode: 'cumulative' },
      { goal_id: GOAL_ID, title: 'Weekly', recurrence_type: 'weekly', scheduled_weekdays: [1, 3, 5], weekly_target_count: 3, progress_mode: 'habit' },
      { goal_id: GOAL_ID, title: 'Weekly no schedule', recurrence_type: 'weekly', progress_mode: 'habit' },
      { goal_id: GOAL_ID, title: 'Weekly mismatch', recurrence_type: 'weekly', scheduled_weekdays: [1, 3], weekly_target_count: 3, progress_mode: 'habit' },
      { goal_id: GOAL_ID, title: 'Daily with due', recurrence_type: 'daily', due_date: '2026-12-30', progress_mode: 'habit' },
      { goal_id: '00000000-0000-0000-0000-000000000000', title: 'Nil UUID', recurrence_type: 'daily', progress_mode: 'habit' },
    ];
    for (const t of tasks) {
      expectFullParity(validateCreateTask(t), createTaskSchema.safeParse(t));
    }

    for (const u of [{}, { status: 'completed' }, { scheduled_weekdays: [1, 2], weekly_target_count: 3 }]) {
      expectFullParity(validateUpdateTask(u), updateTaskSchema.safeParse(u));
    }

    for (const q of [{}, { date: '2026-12-24', goal_id: GOAL_ID }, { date: '2026-02-29' }]) {
      expectFullParity(validateTodayTasksQuery(q), todayTasksQuerySchema.safeParse(q));
    }
  });

  it('matches .ok and .data on check-ins, weekly user settings, and stats query', () => {
    const checkIns: unknown[] = [
      { status: 'done', value_delta: 20, occurred_on: '2026-12-24', idempotency_key: IDEMP_KEY },
      { status: 'partial', value_delta: 5.5, note: '   ', occurred_on: '2026-12-24', idempotency_key: IDEMP_KEY },
      { status: 'done', recorded_value: -0, note: '  Ok  ', occurred_on: '2026-12-24', idempotency_key: IDEMP_KEY },
      { status: 'done', recorded_value: 82.4, occurred_on: '2026-12-24', idempotency_key: IDEMP_KEY },
      { status: 'done', occurred_on: '2026-12-24', idempotency_key: IDEMP_KEY },
      { status: 'skipped', occurred_on: '2026-12-24', idempotency_key: IDEMP_KEY },
      { status: 'skipped', value_delta: 5, occurred_on: '2026-12-24', idempotency_key: IDEMP_KEY },
      { status: 'partial', recorded_value: 82.4, occurred_on: '2026-12-24', idempotency_key: IDEMP_KEY },
      { status: 'done', value_delta: 5, recorded_value: 80, occurred_on: '2026-12-24', idempotency_key: IDEMP_KEY },
      { status: 'done', value_delta: 0, occurred_on: '2026-12-24', idempotency_key: IDEMP_KEY },
      { status: 'done', value_delta: 10, occurred_on: '2026-12-24', idempotency_key: 'bad-uuid' },
      { status: 'done', value_delta: 10, occurred_on: '2026-12-24', idempotency_key: '00000000-0000-0000-0000-000000000000' },
      { entry_type: 'cumulative', status: 'done', value_delta: 10, occurred_on: '2026-12-24', idempotency_key: IDEMP_KEY },
    ];

    for (const c of checkIns) {
      expectFullParity(validateCreateCheckInRequest(c), createCheckInRequestSchema.safeParse(c));
      for (const mode of ['cumulative', 'measurement', 'habit'] as const) {
        const tgMode = validateCheckInForMode(c, mode);
        const zodScoped = createModeScopedCheckInSchema(mode).safeParse(c);
        expect(tgMode.ok).toBe(zodScoped.success);

        if (tgMode.ok && zodScoped.success) {
          const zodResolved = resolvedCheckInInputSchema.safeParse({
            ...(c as Record<string, unknown>),
            entry_type: mode,
          });
          expect(zodResolved.success).toBe(true);
          if (zodResolved.success) {
            expect(tgMode.data).toEqual(zodResolved.data);
          }
        }
      }
    }

    for (const u of [
      {},
      { value_delta: 10, note: '   ' },
      { status: 'skipped', value_delta: 5 },
      { status: 'partial', recorded_value: 70 },
    ]) {
      expectFullParity(validateUpdateCheckInRequest(u), updateCheckInRequestSchema.safeParse(u));
    }

    // HIGH-3: Weekly user settings parity
    const userSettingsCases: unknown[] = [
      {},
      { timezone: 'Asia/Tashkent', reminder_time_local: '08:00' },
      { weekly_summary_enabled: true, weekly_summary_weekday: 7 },
      { weekly_summary_enabled: false, weekly_summary_weekday: 1, language_code: 'uz' },
      { weekly_summary_weekday: 0 },
      { weekly_summary_weekday: 8 },
      { weekly_summary_enabled: 'yes' },
      { timezone: 'UTC+5' },
      { timezone: 'Etc/GMT+5' },
      { timezone: 'Etc/GMT-5' },
      { language_code: '   ' },
      { unknown_field: true },
    ];
    for (const s of userSettingsCases) {
      expectFullParity(validateUpdateUserSettings(s), updateUserSettingsSchema.safeParse(s));
    }

    for (const q of [{}, { range: '7d' }, { range: '365d' }]) {
      expectFullParity(validateStatsOverviewQuery(q), statsOverviewQuerySchema.safeParse(q));
    }

    // Milestone create/update full parity
    const milestoneCreates: unknown[] = [
      { goal_id: GOAL_ID, title: '  Bosqich 1  ' },
      { goal_id: GOAL_ID, title: 'Bosqich 2', sort_order: 2, target_value: 500.5, target_date: '2027-02-01' },
      { goal_id: 'bad-id', title: 'Xato' },
      { goal_id: GOAL_ID, title: '   ' },
      { goal_id: GOAL_ID, title: 'Bad date', target_date: '2026-02-29' },
    ];
    for (const m of milestoneCreates) {
      expectFullParity(validateCreateMilestone(m), createMilestoneSchema.safeParse(m));
    }

    const milestoneUpdates: unknown[] = [
      {},
      { title: 'Yangi', status: 'in_progress' },
      { target_date: null, target_value: null },
      { status: 'invalid' },
    ];
    for (const m of milestoneUpdates) {
      expectFullParity(validateUpdateMilestone(m), updateMilestoneSchema.safeParse(m));
    }
  });
});
