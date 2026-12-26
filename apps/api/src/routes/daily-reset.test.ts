import type {
  ApiSuccessResponse,
  CreateGoalResponse,
  ListGoalsResponse,
  StatsOverviewResponse,
  TelegramAuthResponse,
} from '@goaly/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../app.js';
import { signTelegramInitData } from '../auth/auth.test.js';
import type { D1Database } from '../db/d1.js';
import { createTestD1 } from '../db/d1.test-helper.js';
import { addDays, getLocalDate } from '../domain/timezone.js';

const BOT_TOKEN = '123456789:DAILY_RESET_TEST_BOT_TOKEN';
const JWT_SECRET = 'daily-reset-test-jwt-secret-key-32-chars-min';

describe('Daily goals midnight reset across calendar days (Asia/Tashkent)', () => {
  let db: D1Database;
  let close: () => void;

  beforeAll(async () => {
    const testDb = await createTestD1();
    db = testDb.db;
    close = testDb.close;
  });

  afterAll(() => close());

  it('resets daily water, prayer, book, and habit goals to 0 on a new day while preserving yesterday history and streak', async () => {
    const env = { DB: db, BOT_TOKEN, JWT_SECRET };
    const initData = await signTelegramInitData(
      {
        auth_date: String(Math.floor(Date.now() / 1000) - 5),
        user: JSON.stringify({ id: 705501, first_name: 'Abbos', language_code: 'uz' }),
      },
      BOT_TOKEN,
    );
    const authRes = await app.request(
      '/api/v1/auth/telegram',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ init_data: initData, timezone: 'Asia/Tashkent' }),
      },
      env,
    );
    expect(authRes.status).toBe(200);
    const authBody = (await authRes.json()) as ApiSuccessResponse<TelegramAuthResponse>;
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authBody.data.token}`,
    };

    const todayDate = getLocalDate(new Date(), 'Asia/Tashkent');
    const yesterdayDate = addDays(todayDate, -1);
    const deadlineDate = addDays(yesterdayDate, 30);

    async function createGoal(body: Record<string, unknown>) {
      const res = await app.request(
        '/api/v1/goals',
        { method: 'POST', headers, body: JSON.stringify(body) },
        env,
      );
      expect(res.status).toBe(201);
      const data = (await res.json()) as ApiSuccessResponse<CreateGoalResponse>;
      return data.data.goal;
    }

    async function checkIn(
      goalId: string,
      payload: Record<string, unknown>,
    ) {
      const res = await app.request(
        `/api/v1/goals/${goalId}/check-ins`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            task_id: null,
            status: 'done',
            value_delta: null,
            recorded_value: null,
            note: null,
            idempotency_key: crypto.randomUUID(),
            ...payload,
          }),
        },
        env,
      );
      expect(res.status).toBe(201);
    }

    // 1. Create 4 daily goals + 1 monthly non-resetting goal
    const waterGoal = await createGoal({
      title: 'Kuniga 2 litr suv ichish',
      goal_type: 'custom',
      metric_mode: 'cumulative',
      metric_direction: 'increase',
      unit: 'ml',
      start_value: 0,
      target_value: 2000,
      start_date: yesterdayDate,
      deadline_date: deadlineDate,
      planning_config: {
        horizon: 'daily',
        template_id: 'water-2l',
        visual_theme: 'water',
        quick_step: 250,
      },
    });

    const namazGoal = await createGoal({
      title: '5 vaqt Namozni vaqtida o‘qish',
      goal_type: 'custom',
      metric_mode: 'cumulative',
      metric_direction: 'increase',
      unit: 'mahal',
      start_value: 0,
      target_value: 150,
      start_date: yesterdayDate,
      deadline_date: deadlineDate,
      planning_config: {
        horizon: 'daily',
        template_id: 'namaz-5',
        visual_theme: 'prayer',
        quick_step: 1,
      },
    });

    const bookGoal = await createGoal({
      title: 'Kuniga 20 sahifa kitob o‘qish',
      goal_type: 'reading',
      metric_mode: 'cumulative',
      metric_direction: 'increase',
      unit: 'sahifa',
      start_value: 0,
      target_value: 600,
      start_date: yesterdayDate,
      deadline_date: deadlineDate,
      planning_config: {
        horizon: 'daily',
        template_id: 'book-20p',
        visual_theme: 'book',
        quick_step: 20,
      },
    });

    const sleepGoal = await createGoal({
      title: 'Soat 23:00 gacha uxlash',
      goal_type: 'custom',
      metric_mode: 'habit',
      metric_direction: 'increase',
      unit: 'kun',
      start_value: 0,
      target_value: 30,
      start_date: yesterdayDate,
      deadline_date: deadlineDate,
      planning_config: {
        horizon: 'daily',
        template_id: 'sleep-23',
        visual_theme: 'health',
      },
    });

    const savingsGoal = await createGoal({
      title: 'Favqulodda jamg‘arma',
      goal_type: 'savings',
      metric_mode: 'cumulative',
      metric_direction: 'increase',
      unit: 'mln so‘m',
      start_value: 0,
      target_value: 20,
      start_date: yesterdayDate,
      deadline_date: deadlineDate,
      planning_config: {
        horizon: 'monthly',
        template_id: 'emergency-fund',
        visual_theme: 'savings',
      },
    });

    // 2. Complete ALL goals YESTERDAY
    await checkIn(waterGoal.id, { occurred_on: yesterdayDate, value_delta: 2000 });
    await checkIn(namazGoal.id, { occurred_on: yesterdayDate, value_delta: 1, note: 'Bomdod namozi' });
    await checkIn(namazGoal.id, { occurred_on: yesterdayDate, value_delta: 1, note: 'Peshin namozi' });
    await checkIn(bookGoal.id, { occurred_on: yesterdayDate, value_delta: 20 });
    await checkIn(sleepGoal.id, { occurred_on: yesterdayDate });
    await checkIn(savingsGoal.id, { occurred_on: yesterdayDate, value_delta: 5 });

    // 3. Fetch goals TODAY — every daily goal MUST reset to 0 today while preserving total history!
    const listBeforeToday = await app.request('/api/v1/goals?limit=20', { headers }, env);
    expect(listBeforeToday.status).toBe(200);
    const listBody = (await listBeforeToday.json()) as ApiSuccessResponse<ListGoalsResponse>;
    const byId = new Map(listBody.data.items.map((g) => [g.id, g]));

    // Water: 0 / 2000 ml today, history = 2000 ml
    expect(byId.get(waterGoal.id)).toMatchObject({
      current_value: 2000,
      today_date: todayDate,
      today_value: 0,
      today_target: 2000,
      today_progress_percent: 0,
      today_completed: false,
      today_check_in_notes: [],
    });

    // Namoz: 0 / 5 today, 0 notes today, history = 2 mahal
    expect(byId.get(namazGoal.id)).toMatchObject({
      current_value: 2,
      today_value: 0,
      today_target: 5,
      today_progress_percent: 0,
      today_completed: false,
      today_check_in_notes: [],
    });

    // Daily Book: 0 / 20 today, history = 20 / 600
    expect(byId.get(bookGoal.id)).toMatchObject({
      current_value: 20,
      today_value: 0,
      today_target: 20,
      today_progress_percent: 0,
      today_completed: false,
    });

    // Daily Habit: 0 / 1 today, history = 1 / 30 kun
    expect(byId.get(sleepGoal.id)).toMatchObject({
      current_value: 1,
      today_value: 0,
      today_target: 1,
      today_progress_percent: 0,
      today_completed: false,
    });

    // Monthly Savings: does NOT reset (today_target = null, progress stays 25%)
    expect(byId.get(savingsGoal.id)).toMatchObject({
      current_value: 5,
      progress_percent: 25,
      today_target: null,
      today_value: 0,
    });

    // 4. Now log new check-ins TODAY — today_value increments cleanly from 0!
    await checkIn(waterGoal.id, { occurred_on: todayDate, value_delta: 500 });
    await checkIn(namazGoal.id, { occurred_on: todayDate, value_delta: 1, note: 'Bomdod namozi' });
    await checkIn(sleepGoal.id, { occurred_on: todayDate });

    const listAfterToday = await app.request('/api/v1/goals?limit=20', { headers }, env);
    const afterBody = (await listAfterToday.json()) as ApiSuccessResponse<ListGoalsResponse>;
    const afterById = new Map(afterBody.data.items.map((g) => [g.id, g]));

    expect(afterById.get(waterGoal.id)).toMatchObject({
      current_value: 2500,
      today_value: 500,
      today_target: 2000,
      today_progress_percent: 25,
      today_completed: false,
    });
    expect(afterById.get(namazGoal.id)).toMatchObject({
      current_value: 3,
      today_value: 1,
      today_target: 5,
      today_progress_percent: 20,
      today_check_in_notes: ['Bomdod namozi'],
    });
    expect(afterById.get(sleepGoal.id)).toMatchObject({
      current_value: 2,
      today_value: 1,
      today_target: 1,
      today_progress_percent: 100,
      today_completed: true,
    });

    // 5. Verify stats streak spans BOTH yesterday and today (2 days) & today tasks reflect direct check-ins
    const statsRes = await app.request('/api/v1/stats/overview?range=7d', { headers }, env);
    const statsBody = (await statsRes.json()) as ApiSuccessResponse<StatsOverviewResponse>;
    expect(statsBody.data.streak.current_days).toBe(2);
    expect(statsBody.data.today.completed).toBeGreaterThanOrEqual(1);
  });
});
