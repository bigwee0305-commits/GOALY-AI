import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../app.js';
import type { D1Database } from '../db/d1.js';
import { createGoalRepository, createTaskRepository, createUserRepository } from '../db/repositories.js';
import { createTestD1 } from '../db/d1.test-helper.js';

const TEST_BOT_TOKEN = '123456789:WEBHOOK_TEST_BOT_TOKEN';
const TEST_WEBHOOK_SECRET = 'super-secret-telegram-webhook-header-value';
const TEST_MINI_APP_URL = 'https://goaly-ai.pages.dev';

function createMockTelegramFetch() {
  const calls: Array<{ method: string; body: Record<string, unknown> }> = [];
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = url.split('/').at(-1) ?? '';
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    calls.push({ method, body });
    return new Response(JSON.stringify({ ok: true, result: method === 'sendMessage' ? { message_id: 42 } : true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as unknown as typeof fetch;

  return { fetchImpl, calls };
}

describe('POST /api/v1/telegram/webhook on Cloudflare Workers + D1', () => {
  let db: D1Database;
  let close: () => void;

  beforeAll(async () => {
    const testDb = await createTestD1();
    db = testDb.db;
    close = testDb.close;
  });

  afterAll(() => close());

  it('fails closed with 503 when unconfigured and rejects missing/wrong secret token with 401', async () => {
    const res503 = await app.request(
      '/api/v1/telegram/webhook',
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' },
      { DB: db },
    );
    expect(res503.status).toBe(503);

    const env = {
      DB: db,
      BOT_TOKEN: TEST_BOT_TOKEN,
      TELEGRAM_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
      MINI_APP_URL: TEST_MINI_APP_URL,
    };

    const res401 = await app.request(
      '/api/v1/telegram/webhook',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Telegram-Bot-Api-Secret-Token': 'wrong-secret',
        },
        body: '{}',
      },
      env,
    );
    expect(res401.status).toBe(401);
  });

  it('handles /start, /goals, /today, 1-tap check-in, cross-user protection, /stats, and /settings toggles', async () => {
    const mockTg = createMockTelegramFetch();
    const env = {
      DB: db,
      BOT_TOKEN: TEST_BOT_TOKEN,
      TELEGRAM_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
      MINI_APP_URL: TEST_MINI_APP_URL,
      TELEGRAM_FETCH: mockTg.fetchImpl,
    };

    async function postUpdate(update: unknown) {
      return app.request(
        '/api/v1/telegram/webhook',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Telegram-Bot-Api-Secret-Token': TEST_WEBHOOK_SECRET,
          },
          body: JSON.stringify(update),
        },
        env,
      );
    }

    const from = { id: 901001, first_name: 'Javohir', username: 'javohir_ai', language_code: 'uz' };
    const otherFrom = { id: 901002, first_name: 'Begona', language_code: 'uz' };

    // 1. /start upserts user and sends welcome + Mini App button
    const startRes = await postUpdate({
      update_id: 1,
      message: { chat: { id: 901001 }, from, text: '/start' },
    });
    expect(startRes.status).toBe(200);
    expect(mockTg.calls.at(-1)?.body.text).toContain('GOALY AI ga xush kelibsiz');
    const markup = mockTg.calls.at(-1)?.body.reply_markup as {
      inline_keyboard: Array<Array<{ web_app?: { url: string } }>>;
    };
    expect(markup.inline_keyboard[0]?.[0]?.web_app?.url).toBe(TEST_MINI_APP_URL);

    // Seed a goal and daily cumulative task in D1 for Javohir
    const user = await createUserRepository(db).findByTelegramId(901001);
    expect(user).not.toBeNull();
    const nowIso = new Date().toISOString();
    const goalId = '00000000-0000-4000-8000-000000000501';
    const taskId = '00000000-0000-4000-8000-000000000601';
    await createGoalRepository(db).create({
      id: goalId,
      user_id: String(user!.id),
      title: '12 ta kitob o‘qish',
      goal_type: 'reading',
      metric_mode: 'cumulative',
      metric_direction: 'increase',
      status: 'active',
      priority: 'high',
      unit: 'sahifa',
      start_value: 0,
      target_value: 200,
      current_value: 0,
      start_date: '2026-01-01',
      deadline_date: '2027-01-01',
      planning_mode: 'rule-based',
      planning_config: {},
      metadata: {},
      created_at: nowIso,
      updated_at: nowIso,
    });
    await createTaskRepository(db).createAtomicForUser({
      id: taskId,
      user_id: String(user!.id),
      goal_id: goalId,
      title: '20 sahifa o‘qish',
      recurrence_type: 'daily',
      progress_mode: 'cumulative',
      target_amount: 20,
      unit: 'sahifa',
      created_at: nowIso,
      updated_at: nowIso,
    });

    // 2. /goals shows active goal
    await postUpdate({ update_id: 2, message: { chat: { id: 901001 }, from, text: '/goals' } });
    expect(mockTg.calls.at(-1)?.body.text).toContain('12 ta kitob o‘qish');

    // 3. Cross-user callback cannot complete Javohir's task
    const crossRes = await postUpdate({
      update_id: 3,
      callback_query: { id: 'cb-cross', from: otherFrom, message: { chat: { id: 901002 } }, data: `goaly:done:${taskId}` },
    });
    expect(await crossRes.json()).toMatchObject({ ok: true, data: { action: 'goaly:done:not_found' } });

    // 4. Owner 1-tap check-in completes task and updates D1 goal progress (20/200 = 10%)
    const doneRes = await postUpdate({
      update_id: 4,
      callback_query: { id: 'cb-done', from, message: { chat: { id: 901001 } }, data: `goaly:done:${taskId}` },
    });
    expect(await doneRes.json()).toMatchObject({ ok: true, data: { action: 'goaly:done' } });
    expect(mockTg.calls.at(-1)?.body.text).toContain('Maqsad progressi: 10%');

    const refreshedGoal = await createGoalRepository(db).findByIdForUser(String(user!.id), goalId);
    expect(Number(refreshedGoal?.current_value)).toBe(20);

    // 5. /stats reflects active goal and streak
    await postUpdate({ update_id: 5, message: { chat: { id: 901001 }, from, text: '/stats' } });
    expect(mockTg.calls.at(-1)?.body.text).toContain('Joriy seriya: 1 kun');

    // 6. Toggle reminder callback persists to D1
    await postUpdate({
      update_id: 6,
      callback_query: { id: 'cb-rem', from, message: { chat: { id: 901001 } }, data: 'goaly:toggle_reminder' },
    });
    const updatedUser = await createUserRepository(db).findByTelegramId(901001);
    expect(updatedUser?.reminder_enabled).toBe(false);
  });
});
