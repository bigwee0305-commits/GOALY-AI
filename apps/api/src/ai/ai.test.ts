import type {
  AiCoachResponse,
  AiGoalInterviewResponse,
  ApiSuccessResponse,
  CreateGoalResponse,
  TelegramAuthResponse,
} from '@goaly/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../app.js';
import { signTelegramInitData } from '../auth/auth.test.js';
import type { D1Database } from '../db/d1.js';
import { createTestD1 } from '../db/d1.test-helper.js';
import {
  createGeminiClient,
  DEFAULT_GEMINI_MODEL,
  extractInteractionOutputText,
} from './gemini-client.js';
import { decodeAiCheckInCallback, encodeAiCheckInCallback } from './bot-nlu.js';

const BOT_TOKEN = '123456789:AI_TEST_BOT_TOKEN';
const JWT_SECRET = 'ai-integration-jwt-secret-key-32-chars-minimum';
const WEBHOOK_SECRET = 'ai_webhook_secret_token_32_chars';
const GEMINI_API_KEY = 'AIzaSyTestKeyForUnitTestsOnly123456789';

function makeInteractionJsonResponse(jsonPayload: unknown): Response {
  return new Response(
    JSON.stringify({
      id: 'int_test_123',
      status: 'completed',
      steps: [
        { type: 'thought', content: [{ type: 'text', text: 'internal reasoning' }] },
        {
          type: 'model_output',
          content: [{ type: 'text', text: JSON.stringify(jsonPayload) }],
        },
      ],
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

describe('Gemini AI Integration (A: Goal Interview, B: Coach, C: Bot NLU)', () => {
  let db: D1Database;
  let close: () => void;

  beforeAll(async () => {
    const testDb = await createTestD1();
    db = testDb.db;
    close = testDb.close;
  });

  afterAll(() => close());

  async function authenticate(telegramId: number, firstName: string) {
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
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ init_data: initData, timezone: 'Asia/Tashkent' }),
      },
      { DB: db, BOT_TOKEN, JWT_SECRET },
    );
    const body = (await res.json()) as ApiSuccessResponse<TelegramAuthResponse>;
    return {
      headers: {
        Authorization: `Bearer ${body.data.token}`,
        'content-type': 'application/json',
      },
      user: body.data.user,
    };
  }

  it('calls official Gemini Interactions API v1 with gemini-helium and extracts output_text cleanly', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe('https://generativelanguage.googleapis.com/v1/interactions');
      const headers = init?.headers as Record<string, string>;
      expect(headers['x-goog-api-key']).toBe(GEMINI_API_KEY);
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(body.model).toBe(DEFAULT_GEMINI_MODEL);
      expect(body.store).toBe(false);
      return makeInteractionJsonResponse({ ok: true, answer: 42 });
    });

    const client = createGeminiClient({
      apiKey: GEMINI_API_KEY,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    const result = await client.generateJson<{ ok: boolean; answer: number }>({
      systemInstruction: 'Test system',
      input: 'Test input',
      schema: { type: 'object' },
    });

    expect(result.model).toBe('gemini-helium');
    expect(result.data).toEqual({ ok: true, answer: 42 });
    expect(
      extractInteractionOutputText({
        steps: [
          { type: 'user_input', content: [{ type: 'text', text: 'hi' }] },
          { type: 'thought', content: [{ type: 'text', text: 'hidden' }] },
          { type: 'model_output', content: [{ type: 'text', text: 'final' }] },
        ],
      }),
    ).toBe('final');
  });

  it('encodes and decodes compact Telegram check-in callback payloads within 64 bytes', () => {
    const uuid = '11111111-2222-4333-8444-555555555555';
    const encoded = encodeAiCheckInCallback({
      targetKind: 't',
      targetId: uuid,
      status: 'done',
      value: 25.5,
    });
    expect(encoded).not.toBeNull();
    expect(encoded!.length).toBeLessThanOrEqual(64);

    const decoded = decodeAiCheckInCallback(encoded!);
    expect(decoded).toEqual({
      targetKind: 't',
      targetId: uuid,
      status: 'done',
      value: 25.5,
    });
  });

  it('runs multi-turn AI Goal Interview (asking -> ready), saves approved custom_plan, and runs AI Coach', async () => {
    const auth = await authenticate(880001, 'Sardor');
    let geminiCallCount = 0;

    const geminiFetch = vi.fn(async () => {
      geminiCallCount += 1;
      if (geminiCallCount === 1) {
        return makeInteractionJsonResponse({
          status: 'asking',
          assistant_message: 'Ajoyib! Qancha muddat ichida nechta sahifa o‘qishni rejalashtiryapsiz?',
          quick_replies: ['30 kunda 300 sahifa', '60 kunda 600 sahifa'],
          draft: null,
        });
      }
      if (geminiCallCount === 2) {
        return makeInteractionJsonResponse({
          status: 'ready',
          assistant_message: 'Rejangiz tayyor! Quyida bosqichlar va kunlik vazifani tekshiring.',
          quick_replies: [],
          draft: {
            title: '30 kunda 1 ta kitob o‘qish',
            description: 'Har kuni kechqurun mutolaa qilish',
            goal_type: 'reading',
            metric_mode: 'cumulative',
            metric_direction: 'increase',
            unit: 'sahifa',
            start_value: 0,
            target_value: 300,
            deadline_days: 30,
            priority: 'high',
            milestones: [
              { title: 'Birinchi 150 sahifa', target_value: 150, day_offset: 15 },
              { title: 'Kitobni to‘liq yakunlash', target_value: 300, day_offset: 30 },
            ],
            tasks: [
              {
                title: 'Kechqurun 10 sahifa o‘qish',
                recurrence_type: 'daily',
                target_amount: 10,
                unit: 'sahifa',
              },
            ],
            notices: ['Har kuni bir xil vaqtda o‘qish odatni mustahkamlaydi.'],
          },
        });
      }
      // 3rd call: AI Coach
      return makeInteractionJsonResponse({
        headline: 'Sardor, bugungi mutolaa bilan boshlang!',
        summary: '“30 kunda 1 ta kitob o‘qish” maqsadingiz faol. Bugun 10 sahifa o‘qish rejalashtirilgan.',
        action_items: [
          'Kechqurun 10 sahifa o‘qish vazifasini yakunlang.',
          'Progressni qayd etib birinchi kunlik seriyangizni boshlang.',
        ],
        encouragement: 'Birinchi qadam — g‘alabaning yarmi!',
      });
    });

    const env = {
      DB: db,
      BOT_TOKEN,
      JWT_SECRET,
      GEMINI_API_KEY,
      GEMINI_FETCH: geminiFetch as unknown as typeof fetch,
    };

    // Turn 1: asking
    const turn1 = await app.request(
      '/api/v1/ai/goal-interview',
      {
        method: 'POST',
        headers: auth.headers,
        body: JSON.stringify({
          messages: [{ role: 'user', text: 'Kitob o‘qish odatini yo‘lga qo‘ymoqchiman' }],
        }),
      },
      env,
    );
    expect(turn1.status).toBe(200);
    const t1Body = (await turn1.json()) as ApiSuccessResponse<AiGoalInterviewResponse>;
    expect(t1Body.data.status).toBe('asking');
    expect(t1Body.data.ai_powered).toBe(true);
    expect(t1Body.data.quick_replies).toHaveLength(2);

    // Turn 2: ready with full draft
    const turn2 = await app.request(
      '/api/v1/ai/goal-interview',
      {
        method: 'POST',
        headers: auth.headers,
        body: JSON.stringify({
          messages: [
            { role: 'user', text: 'Kitob o‘qish odatini yo‘lga qo‘ymoqchiman' },
            { role: 'assistant', text: t1Body.data.assistant_message },
            { role: 'user', text: '30 kunda 300 sahifa' },
          ],
        }),
      },
      env,
    );
    expect(turn2.status).toBe(200);
    const t2Body = (await turn2.json()) as ApiSuccessResponse<AiGoalInterviewResponse>;
    expect(t2Body.data.status).toBe('ready');
    expect(t2Body.data.draft?.goal.planning_mode).toBe('ai');
    expect(t2Body.data.draft?.milestones).toHaveLength(2);
    expect(t2Body.data.draft?.tasks).toHaveLength(1);

    // Save approved AI draft to D1 via POST /api/v1/goals
    const saveRes = await app.request(
      '/api/v1/goals',
      {
        method: 'POST',
        headers: auth.headers,
        body: JSON.stringify(t2Body.data.draft!.goal),
      },
      env,
    );
    expect(saveRes.status).toBe(201);
    const saved = (await saveRes.json()) as ApiSuccessResponse<CreateGoalResponse>;
    expect(saved.data.goal.planning_mode).toBe('ai');
    expect(saved.data.milestones).toHaveLength(2);
    expect(saved.data.tasks[0]?.title).toBe('Kechqurun 10 sahifa o‘qish');

    // Run AI Coach over live D1 state
    const coachRes = await app.request(
      '/api/v1/ai/coach',
      {
        method: 'POST',
        headers: auth.headers,
        body: JSON.stringify({ focus: 'daily' }),
      },
      env,
    );
    expect(coachRes.status).toBe(200);
    const coachBody = (await coachRes.json()) as ApiSuccessResponse<AiCoachResponse>;
    expect(coachBody.data.ai_powered).toBe(true);
    expect(coachBody.data.model).toBe('gemini-helium');
    expect(coachBody.data.action_items).toHaveLength(2);

    // Test Bot C: Free-text NLU -> confirmation button -> confirmed D1 write!
    const sentMessages: Array<{ method: string; body: Record<string, unknown> }> = [];
    const telegramFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = String(input).split('/').pop() ?? '';
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      sentMessages.push({ method, body });
      return new Response(JSON.stringify({ ok: true, result: { message_id: 99 } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const nluGeminiFetch = vi.fn(async () =>
      makeInteractionJsonResponse({
        intent: 'check_in',
        task_id: saved.data.tasks[0]!.id,
        goal_id: saved.data.goal.id,
        status: 'done',
        value: 15,
        reply: '15 sahifa qayd etamizmi?',
      }),
    );

    const webhookEnv = {
      DB: db,
      BOT_TOKEN,
      TELEGRAM_WEBHOOK_SECRET: WEBHOOK_SECRET,
      MINI_APP_URL: 'https://goaly-ai.pages.dev',
      GEMINI_API_KEY,
      TELEGRAM_FETCH: telegramFetch as unknown as typeof fetch,
      GEMINI_FETCH: nluGeminiFetch as unknown as typeof fetch,
    };

    const nlRes = await app.request(
      '/api/v1/telegram/webhook',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'X-Telegram-Bot-Api-Secret-Token': WEBHOOK_SECRET,
        },
        body: JSON.stringify({
          update_id: 5001,
          message: {
            chat: { id: 880001 },
            from: { id: 880001, first_name: 'Sardor', language_code: 'uz' },
            text: 'Bugun 15 sahifa kitob o‘qidim',
          },
        }),
      },
      webhookEnv,
    );
    expect(nlRes.status).toBe(200);
    const confirmMsg = sentMessages.find((m) => m.method === 'sendMessage');
    const kb = (confirmMsg?.body.reply_markup as { inline_keyboard?: Array<Array<{ callback_data?: string }>> })
      ?.inline_keyboard;
    const confirmCbData = kb?.[0]?.[0]?.callback_data;
    expect(confirmCbData).toMatch(/^g:c:t:/);

    // User taps "✅ Tasdiqlash"
    const cbRes = await app.request(
      '/api/v1/telegram/webhook',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'X-Telegram-Bot-Api-Secret-Token': WEBHOOK_SECRET,
        },
        body: JSON.stringify({
          update_id: 5002,
          callback_query: {
            id: 'cb_ai_confirm_1',
            from: { id: 880001, first_name: 'Sardor', language_code: 'uz' },
            message: { chat: { id: 880001 } },
            data: confirmCbData,
          },
        }),
      },
      webhookEnv,
    );
    expect(cbRes.status).toBe(200);

    // Verify D1 goal current_value updated to 15!
    const detailRes = await app.request(
      `/api/v1/goals/${saved.data.goal.id}`,
      { headers: auth.headers },
      env,
    );
    const detailBody = (await detailRes.json()) as ApiSuccessResponse<{ goal: { current_value: number } }>;
    expect(detailBody.data.goal.current_value).toBe(15);
  });

  it('gracefully falls back without GEMINI_API_KEY so UI never breaks', async () => {
    const auth = await authenticate(880002, 'Dilshod');
    const envNoAi = { DB: db, BOT_TOKEN, JWT_SECRET };

    const res = await app.request(
      '/api/v1/ai/goal-interview',
      {
        method: 'POST',
        headers: auth.headers,
        body: JSON.stringify({
          messages: [
            { role: 'user', text: 'Ingliz tilini o‘rganmoqchiman' },
            { role: 'assistant', text: 'Qancha muddat?' },
            { role: 'user', text: '60 kunda 40 dars' },
          ],
        }),
      },
      envNoAi,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as ApiSuccessResponse<AiGoalInterviewResponse>;
    expect(body.data.status).toBe('ready');
    expect(body.data.ai_powered).toBe(false);
    expect(body.data.draft?.goal.goal_type).toBe('language');

    const coachRes = await app.request(
      '/api/v1/ai/coach',
      { method: 'POST', headers: auth.headers, body: '{}' },
      envNoAi,
    );
    expect(coachRes.status).toBe(200);
    const coach = (await coachRes.json()) as ApiSuccessResponse<AiCoachResponse>;
    expect(coach.data.ai_powered).toBe(false);
    expect(coach.data.action_items.length).toBeGreaterThan(0);
  });
});
