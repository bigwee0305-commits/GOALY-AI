import type {
  ApiErrorResponse,
  ApiSuccessResponse,
  CheckInMutationResponse,
  CreateGoalResponse,
  DeleteGoalResponse,
  GoalDetailResponse,
  ListGoalsResponse,
  StatsOverviewResponse,
  TelegramAuthResponse,
  TodayTasksResponse,
  UpdateGoalResponse,
  VoidCheckInResponse,
} from '@goaly/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../app.js';
import { signTelegramInitData } from '../auth/auth.test.js';
import type { D1Database } from '../db/d1.js';
import { createTestD1 } from '../db/d1.test-helper.js';

const BOT_TOKEN = '123456789:INTEGRATION_TEST_BOT_TOKEN';
const JWT_SECRET = 'integration-test-jwt-secret-key-32-chars-minimum';

describe('Full GOALY AI REST API integration over D1', () => {
  let db: D1Database;
  let close: () => void;

  beforeAll(async () => {
    const testDb = await createTestD1();
    db = testDb.db;
    close = testDb.close;
  });

  afterAll(() => close());

  async function authenticate(telegramId: number, firstName: string) {
    const env = { DB: db, BOT_TOKEN, JWT_SECRET };
    const initData = await signTelegramInitData(
      {
        auth_date: String(Math.floor(Date.now() / 1000) - 5),
        user: JSON.stringify({ id: telegramId, first_name: firstName, language_code: 'uz' }),
      },
      BOT_TOKEN,
    );
    const res = await app.request(
      '/api/v1/auth/telegram',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ init_data: initData, timezone: 'Asia/Tashkent' }),
      },
      env,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as ApiSuccessResponse<TelegramAuthResponse>;
    return { token: body.data.token, user: body.data.user, env };
  }

  it('runs complete Goal, Milestone, Task, Check-in, Stats, and cross-user IDOR lifecycle', async () => {
    const alice = await authenticate(700101, 'Alice');
    const bob = await authenticate(700102, 'Bob');
    const env = alice.env;

    const aliceHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${alice.token}`,
    };
    const bobHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bob.token}`,
    };

    // 1. Create reading goal with auto_plan=true
    const createRes = await app.request(
      '/api/v1/goals',
      {
        method: 'POST',
        headers: aliceHeaders,
        body: JSON.stringify({
          title: '12 ta kitob o‘qish',
          description: 'Yillik mutolaa rejasi',
          goal_type: 'reading',
          metric_mode: 'cumulative',
          metric_direction: 'increase',
          unit: 'sahifa',
          start_value: 0,
          target_value: 300,
          start_date: '2026-12-01',
          deadline_date: '2026-12-30',
          priority: 'high',
          auto_plan: true,
        }),
      },
      env,
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as ApiSuccessResponse<CreateGoalResponse>;
    expect(created.data.goal.title).toBe('12 ta kitob o‘qish');
    expect(created.data.milestones.length).toBeGreaterThanOrEqual(2);
    expect(created.data.tasks.length).toBe(1);
    const goalId = created.data.goal.id;
    const taskId = created.data.tasks[0]!.id;

    // 2. Reject planning_mode='ai' cleanly in MVP
    const invalidDateRes = await app.request(
      '/api/v1/goals',
      {
        method: 'POST',
        headers: aliceHeaders,
        body: JSON.stringify({
          title: 'Invalid deadline test',
          goal_type: 'reading',
          metric_mode: 'cumulative',
          metric_direction: 'increase',
          unit: 'sahifa',
          start_value: 0,
          target_value: 100,
          start_date: '2026-12-30',
          deadline_date: '2026-12-01',
          planning_mode: 'rule-based',
        }),
      },
      env,
    );
    expect(invalidDateRes.status).toBe(400);

    // 3. List goals & verify Bob cannot see or access Alice's goal (IDOR protection)
    const listRes = await app.request('/api/v1/goals?limit=20', { headers: aliceHeaders }, env);
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as ApiSuccessResponse<ListGoalsResponse>;
    expect(listBody.data.items).toHaveLength(1);
    expect(listBody.data.items[0]?.active_task_count).toBe(1);

    const bobGetRes = await app.request(`/api/v1/goals/${goalId}`, { headers: bobHeaders }, env);
    expect(bobGetRes.status).toBe(404);

    // 4. Fetch today tasks for Alice
    const todayDate = '2026-12-25';
    const todayRes = await app.request(
      `/api/v1/tasks/today?date=${todayDate}`,
      { headers: aliceHeaders },
      env,
    );
    expect(todayRes.status).toBe(200);
    const todayBody = (await todayRes.json()) as ApiSuccessResponse<TodayTasksResponse>;
    expect(todayBody.data.summary).toEqual({ total: 1, completed: 0, remaining: 1 });
    expect(todayBody.data.items[0]?.id).toBe(taskId);

    // 5. Submit idempotent check-in (+30 pages)
    const idemKey = '00000000-0000-4000-8000-000000000777';
    const checkInPayload = {
      task_id: taskId,
      status: 'done',
      value_delta: 30,
      recorded_value: null,
      note: 'Ajoyib kun',
      occurred_on: todayDate,
      idempotency_key: idemKey,
    };

    const ciRes = await app.request(
      `/api/v1/goals/${goalId}/check-ins`,
      { method: 'POST', headers: aliceHeaders, body: JSON.stringify(checkInPayload) },
      env,
    );
    expect(ciRes.status).toBe(201);
    const ciBody = (await ciRes.json()) as ApiSuccessResponse<CheckInMutationResponse>;
    expect(ciBody.data.idempotent_replay).toBe(false);
    expect(ciBody.data.goal_progress).toMatchObject({
      current_value: 30,
      progress_percent: 10,
    });
    const checkInId = ciBody.data.check_in.id;

    // 6. Identical replay returns 200 idempotent_replay=true without double counting
    const replayRes = await app.request(
      `/api/v1/goals/${goalId}/check-ins`,
      { method: 'POST', headers: aliceHeaders, body: JSON.stringify(checkInPayload) },
      env,
    );
    expect(replayRes.status).toBe(200);
    const replayBody = (await replayRes.json()) as ApiSuccessResponse<CheckInMutationResponse>;
    expect(replayBody.data.idempotent_replay).toBe(true);
    expect(replayBody.data.goal_progress.current_value).toBe(30);

    // 7. Conflicting payload with same idempotency_key returns 409 IDEMPOTENCY_KEY_CONFLICT
    const conflictRes = await app.request(
      `/api/v1/goals/${goalId}/check-ins`,
      {
        method: 'POST',
        headers: aliceHeaders,
        body: JSON.stringify({ ...checkInPayload, value_delta: 99 }),
      },
      env,
    );
    expect(conflictRes.status).toBe(409);
    const conflictBody = (await conflictRes.json()) as ApiErrorResponse;
    expect(conflictBody.error.code).toBe('IDEMPOTENCY_KEY_CONFLICT');

    // 8. Edit check-in (+30 -> +60) recomputes goal progress atomically (60/300 = 20%)
    const editCiRes = await app.request(
      `/api/v1/check-ins/${checkInId}`,
      { method: 'PATCH', headers: aliceHeaders, body: JSON.stringify({ value_delta: 60 }) },
      env,
    );
    expect(editCiRes.status).toBe(200);
    const editCiBody = (await editCiRes.json()) as ApiSuccessResponse<CheckInMutationResponse>;
    expect(editCiBody.data.goal_progress).toMatchObject({
      current_value: 60,
      progress_percent: 20,
    });

    // 9. Stats overview reflects 1 active goal and daily_series
    const statsRes = await app.request('/api/v1/stats/overview?range=7d', { headers: aliceHeaders }, env);
    expect(statsRes.status).toBe(200);
    const statsBody = (await statsRes.json()) as ApiSuccessResponse<StatsOverviewResponse>;
    expect(statsBody.data.active_goals_count).toBe(1);
    expect(statsBody.data.daily_series).toHaveLength(7);

    // 10. Update goal with recalculate_plan=true
    const updRes = await app.request(
      `/api/v1/goals/${goalId}`,
      {
        method: 'PATCH',
        headers: aliceHeaders,
        body: JSON.stringify({ title: '15 ta kitob o‘qish', target_value: 400, recalculate_plan: true }),
      },
      env,
    );
    expect(updRes.status).toBe(200);
    const updBody = (await updRes.json()) as ApiSuccessResponse<UpdateGoalResponse>;
    expect(updBody.data.recalculated).toBe(true);
    expect(updBody.data.goal.title).toBe('15 ta kitob o‘qish');

    // 11. Goal detail returns updated milestones, tasks, and check-ins
    const detailRes = await app.request(`/api/v1/goals/${goalId}`, { headers: aliceHeaders }, env);
    expect(detailRes.status).toBe(200);
    const detailBody = (await detailRes.json()) as ApiSuccessResponse<GoalDetailResponse>;
    expect(detailBody.data.recent_check_ins).toHaveLength(1);
    expect(detailBody.data.metrics.progress_percent).toBe(15); // 60 / 400 = 15%

    // 12. Void check-in resets progress back to 0%
    const voidRes = await app.request(
      `/api/v1/check-ins/${checkInId}`,
      { method: 'DELETE', headers: aliceHeaders },
      env,
    );
    expect(voidRes.status).toBe(200);
    const voidBody = (await voidRes.json()) as ApiSuccessResponse<VoidCheckInResponse>;
    expect(voidBody.data.goal_progress.current_value).toBe(0);

    // 13. Soft-delete goal archives goal + tasks while keeping history
    const delRes = await app.request(
      `/api/v1/goals/${goalId}`,
      { method: 'DELETE', headers: aliceHeaders },
      env,
    );
    expect(delRes.status).toBe(200);
    const delBody = (await delRes.json()) as ApiSuccessResponse<DeleteGoalResponse>;
    expect(delBody.data.status).toBe('archived');

    const afterList = await app.request('/api/v1/goals', { headers: aliceHeaders }, env);
    const afterListBody = (await afterList.json()) as ApiSuccessResponse<ListGoalsResponse>;
    expect(afterListBody.data.items).toHaveLength(0);
  });

  it('supports comma-separated CORS_ORIGIN allowlist for Cloudflare Pages + local dev', async () => {
    const corsEnv = {
      DB: db,
      BOT_TOKEN,
      JWT_SECRET,
      CORS_ORIGIN: 'https://goaly-ai.pages.dev, http://localhost:5173',
    };

    const allowed = await app.request(
      '/api/v1/health',
      { headers: { Origin: 'https://goaly-ai.pages.dev' } },
      corsEnv,
    );
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get('access-control-allow-origin')).toBe('https://goaly-ai.pages.dev');

    const localAllowed = await app.request(
      '/api/v1/health',
      { headers: { Origin: 'http://localhost:5173' } },
      corsEnv,
    );
    expect(localAllowed.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');

    const blocked = await app.request(
      '/api/v1/health',
      { headers: { Origin: 'https://evil.example.com' } },
      corsEnv,
    );
    expect(blocked.headers.get('access-control-allow-origin')).toBeNull();
  });
});
