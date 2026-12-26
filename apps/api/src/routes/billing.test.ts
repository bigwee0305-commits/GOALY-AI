import type {
  ApiErrorResponse,
  ApiSuccessResponse,
  BillingPlansResponse,
  CreateStarsInvoiceResponse,
  TelegramAuthResponse,
} from '@goaly/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../app.js';
import { signTelegramInitData } from '../auth/auth.test.js';
import type { D1Database } from '../db/d1.js';
import { createTestD1 } from '../db/d1.test-helper.js';
import { handleTelegramWebhookUpdate } from '../telegram/webhook-handler.js';
import { buildStarsPayload, FREE_MAX_ACTIVE_GOALS, FREE_MAX_DAILY_AI_REQUESTS } from './billing.js';

const BOT_TOKEN = '123456789:BILLING_TEST_BOT_TOKEN';
const JWT_SECRET = 'billing-test-jwt-secret-key-32-chars-minimum';
const WEBHOOK_SECRET = 'billing-webhook-secret-token-12345';
const ADMIN_TG_ID = 7770001;

async function authUser(
  env: {
    DB: D1Database;
    BOT_TOKEN: string;
    JWT_SECRET: string;
    SUPPORT_USERNAME?: string;
    TELEGRAM_FETCH?: typeof fetch;
  },
  telegramId: number,
  firstName: string,
) {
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
  return {
    token: body.data.token,
    user: body.data.user,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${body.data.token}`,
    },
  };
}

function makeGoalPayload(idx: number) {
  return {
    title: `Maqsad ${idx}`,
    goal_type: 'custom' as const,
    metric_mode: 'habit' as const,
    metric_direction: 'increase' as const,
    unit: 'kun',
    start_value: 0,
    target_value: 30,
    start_date: '2026-12-26',
    deadline_date: '2027-01-25',
    auto_plan: false,
  };
}

describe('GOALY PRO Monetization, Free Limits, Stars Webhook & Founder Admin', () => {
  let db: D1Database;
  let close: () => void;

  beforeAll(async () => {
    const testDb = await createTestD1();
    db = testDb.db;
    close = testDb.close;
  });

  afterAll(() => close());

  it('enforces Free limits (5 goals, 5 AI/day), processes Stars invoice & idempotent payment, then unlocks PRO unlimited access', async () => {
    const invoiceCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const mockTelegramFetch: typeof fetch = vi.fn(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      invoiceCalls.push({ url, body });
      if (url.endsWith('/createInvoiceLink')) {
        return new Response(
          JSON.stringify({ ok: true, result: 'https://t.me/$goaly_pro_test_invoice' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ ok: true, result: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const env = {
      DB: db,
      BOT_TOKEN,
      JWT_SECRET,
      TELEGRAM_WEBHOOK_SECRET: WEBHOOK_SECRET,
      SUPPORT_USERNAME: '@goaly_support',
      ADMIN_TELEGRAM_IDS: String(ADMIN_TG_ID),
      TELEGRAM_FETCH: mockTelegramFetch,
    };

    const user = await authUser(env, 920001, 'Aziz');

    // 1. Billing plans show Free usage & both plans
    const plansRes = await app.request('/api/v1/billing/plans', { headers: user.headers }, env);
    expect(plansRes.status).toBe(200);
    const plansBody = (await plansRes.json()) as ApiSuccessResponse<BillingPlansResponse>;
    expect(plansBody.data.is_pro).toBe(false);
    expect(plansBody.data.free_limits.max_active_goals).toBe(FREE_MAX_ACTIVE_GOALS);
    expect(plansBody.data.free_limits.max_daily_ai_requests).toBe(FREE_MAX_DAILY_AI_REQUESTS);
    expect(plansBody.data.support_username).toBe('goaly_support');
    expect(plansBody.data.plans.map((p) => p.id)).toEqual(['pro_monthly', 'pro_yearly']);

    // 2. Create 5 goals (allowed) -> 6th goal rejected with 403 PRO_REQUIRED
    for (let i = 1; i <= FREE_MAX_ACTIVE_GOALS; i += 1) {
      const r = await app.request(
        '/api/v1/goals',
        { method: 'POST', headers: user.headers, body: JSON.stringify(makeGoalPayload(i)) },
        env,
      );
      expect(r.status).toBe(201);
    }
    const sixthGoalRes = await app.request(
      '/api/v1/goals',
      { method: 'POST', headers: user.headers, body: JSON.stringify(makeGoalPayload(6)) },
      env,
    );
    expect(sixthGoalRes.status).toBe(403);
    const sixthErr = (await sixthGoalRes.json()) as ApiErrorResponse;
    expect(sixthErr.error.code).toBe('PRO_REQUIRED');

    // 3. Make 5 AI coach calls (allowed) -> 6th rejected with 403 PRO_REQUIRED
    for (let i = 1; i <= FREE_MAX_DAILY_AI_REQUESTS; i += 1) {
      const r = await app.request(
        '/api/v1/ai/coach',
        { method: 'POST', headers: user.headers, body: JSON.stringify({ focus: 'daily' }) },
        env,
      );
      expect(r.status).toBe(200);
    }
    const sixthAiRes = await app.request(
      '/api/v1/ai/coach',
      { method: 'POST', headers: user.headers, body: JSON.stringify({ focus: 'daily' }) },
      env,
    );
    expect(sixthAiRes.status).toBe(403);
    const sixthAiErr = (await sixthAiRes.json()) as ApiErrorResponse;
    expect(sixthAiErr.error.code).toBe('PRO_REQUIRED');

    // 4. Create Telegram Stars invoice link
    const invRes = await app.request(
      '/api/v1/billing/stars-invoice',
      { method: 'POST', headers: user.headers, body: JSON.stringify({ plan_id: 'pro_monthly' }) },
      env,
    );
    expect(invRes.status).toBe(200);
    const invBody = (await invRes.json()) as ApiSuccessResponse<CreateStarsInvoiceResponse>;
    expect(invBody.data.invoice_url).toBe('https://t.me/$goaly_pro_test_invoice');
    expect(invBody.data.stars_price).toBe(150);
    expect(invBody.data.duration_days).toBe(30);
    expect(invoiceCalls[0]?.body.currency).toBe('XTR');
    expect(invoiceCalls[0]?.body.provider_token).toBe('');

    const invoicePayload = String(invoiceCalls[0]?.body.payload);
    expect(invoicePayload.startsWith(`pro:pro_monthly:${user.user.id}:`)).toBe(true);

    // 5. Webhook pre_checkout_query: reject tampered amount, approve valid amount
    const preCheckoutAnswers: Array<{ pre_checkout_query_id: string; ok: boolean; error_message?: string }> = [];
    const sentMessages: Array<{ chat_id: number; text: string }> = [];
    const mockBotApi = {
      sendMessage: vi.fn(async (p: { chat_id: number; text: string }) => {
        sentMessages.push({ chat_id: p.chat_id, text: p.text });
        return { message_id: 1 };
      }),
      answerCallbackQuery: vi.fn(async () => true),
      answerPreCheckoutQuery: vi.fn(async (p: { pre_checkout_query_id: string; ok: boolean; error_message?: string }) => {
        preCheckoutAnswers.push(p);
        return true;
      }),
      setMyCommands: vi.fn(async () => true),
      setChatMenuButton: vi.fn(async () => true),
    };

    const badPre = await handleTelegramWebhookUpdate(
      {
        pre_checkout_query: {
          id: 'pq_tampered',
          from: { id: 920001, first_name: 'Aziz' },
          currency: 'XTR',
          total_amount: 1, // tampered!
          invoice_payload: invoicePayload,
        },
      },
      { db, botApi: mockBotApi, miniAppUrl: null, adminTelegramIds: String(ADMIN_TG_ID) },
    );
    expect(badPre.action).toBe('stars:pre_checkout_rejected');
    expect(preCheckoutAnswers[0]?.ok).toBe(false);

    const goodPre = await handleTelegramWebhookUpdate(
      {
        pre_checkout_query: {
          id: 'pq_valid',
          from: { id: 920001, first_name: 'Aziz' },
          currency: 'XTR',
          total_amount: 150,
          invoice_payload: invoicePayload,
        },
      },
      { db, botApi: mockBotApi, miniAppUrl: null, adminTelegramIds: String(ADMIN_TG_ID) },
    );
    expect(goodPre.action).toBe('stars:pre_checkout_ok');
    expect(preCheckoutAnswers[1]?.ok).toBe(true);

    // 6. Webhook successful_payment grants PRO idempotently (replay does not double days)
    const paymentUpdate = {
      message: {
        chat: { id: 920001, type: 'private' },
        from: { id: 920001, first_name: 'Aziz' },
        successful_payment: {
          currency: 'XTR',
          total_amount: 150,
          invoice_payload: invoicePayload,
          telegram_payment_charge_id: 'tg_charge_unique_001',
        },
      },
    };
    const payRes1 = await handleTelegramWebhookUpdate(paymentUpdate, {
      db,
      botApi: mockBotApi,
      miniAppUrl: null,
      adminTelegramIds: String(ADMIN_TG_ID),
    });
    expect(payRes1.action).toBe('stars:successful_payment');

    const plansAfterPay1 = (await (
      await app.request('/api/v1/billing/plans', { headers: user.headers }, env)
    ).json()) as ApiSuccessResponse<BillingPlansResponse>;
    expect(plansAfterPay1.data.is_pro).toBe(true);
    expect(plansAfterPay1.data.pro_days_left).toBe(30);
    const proUntilAfterPay1 = plansAfterPay1.data.pro_until;

    // Replay same charge_id -> pro_until unchanged
    await handleTelegramWebhookUpdate(paymentUpdate, {
      db,
      botApi: mockBotApi,
      miniAppUrl: null,
      adminTelegramIds: String(ADMIN_TG_ID),
    });
    const plansAfterReplay = (await (
      await app.request('/api/v1/billing/plans', { headers: user.headers }, env)
    ).json()) as ApiSuccessResponse<BillingPlansResponse>;
    expect(plansAfterReplay.data.pro_until).toBe(proUntilAfterPay1);

    // 7. Now user is PRO -> 6th goal & 6th daily AI call BOTH succeed!
    const sixthGoalPro = await app.request(
      '/api/v1/goals',
      { method: 'POST', headers: user.headers, body: JSON.stringify(makeGoalPayload(6)) },
      env,
    );
    expect(sixthGoalPro.status).toBe(201);

    const sixthAiPro = await app.request(
      '/api/v1/ai/coach',
      { method: 'POST', headers: user.headers, body: JSON.stringify({ focus: 'daily' }) },
      env,
    );
    expect(sixthAiPro.status).toBe(200);

    // Verify helper exports sanity
    expect(buildStarsPayload('pro_yearly', user.user.id)).toContain(`pro:pro_yearly:${user.user.id}:`);
  });

  it('gates /admin, /grantpro, /revokepro to ADMIN_TELEGRAM_IDS while allowing /myid for everyone', async () => {
    const sent: Array<{ chat_id: number; text: string }> = [];
    const mockBotApi = {
      sendMessage: vi.fn(async (p: { chat_id: number; text: string }) => {
        sent.push({ chat_id: p.chat_id, text: p.text });
        return { message_id: sent.length };
      }),
      answerCallbackQuery: vi.fn(async () => true),
      setMyCommands: vi.fn(async () => true),
      setChatMenuButton: vi.fn(async () => true),
    };
    const deps = { db, botApi: mockBotApi, miniAppUrl: null, adminTelegramIds: `${ADMIN_TG_ID}, 8880002` };

    // Regular user runs /myid -> allowed
    const myIdRes = await handleTelegramWebhookUpdate(
      {
        message: {
          chat: { id: 920055, type: 'private' },
          from: { id: 920055, first_name: 'Dilshod' },
          text: '/myid',
        },
      },
      deps,
    );
    expect(myIdRes.action).toBe('/myid');
    expect(sent.at(-1)?.text).toContain('920055');

    // Regular user runs /admin, /grantpro, /revokepro -> all denied
    const deniedAdmin = await handleTelegramWebhookUpdate(
      {
        message: {
          chat: { id: 920055, type: 'private' },
          from: { id: 920055, first_name: 'Dilshod' },
          text: '/admin',
        },
      },
      deps,
    );
    expect(deniedAdmin.action).toBe('/admin:denied');

    const deniedGrant = await handleTelegramWebhookUpdate(
      {
        message: {
          chat: { id: 920055, type: 'private' },
          from: { id: 920055, first_name: 'Dilshod' },
          text: '/grantpro 920055 30',
        },
      },
      deps,
    );
    expect(deniedGrant.action).toBe('/grantpro:denied');

    const deniedRevoke = await handleTelegramWebhookUpdate(
      {
        message: {
          chat: { id: 920055, type: 'private' },
          from: { id: 920055, first_name: 'Dilshod' },
          text: '/revokepro 920055',
        },
      },
      deps,
    );
    expect(deniedRevoke.action).toBe('/revokepro:denied');

    // Founder Admin grants PRO to 920055 for 45 days
    const grantRes = await handleTelegramWebhookUpdate(
      {
        message: {
          chat: { id: ADMIN_TG_ID, type: 'private' },
          from: { id: ADMIN_TG_ID, first_name: 'Abbos' },
          text: '/grantpro 920055 45',
        },
      },
      deps,
    );
    expect(grantRes.action).toBe('/grantpro');
    expect(sent.some((m) => m.chat_id === 920055 && m.text.includes('+45 kun GOALY PRO'))).toBe(true);
    expect(sent.at(-1)?.chat_id).toBe(ADMIN_TG_ID);
    expect(sent.at(-1)?.text).toContain('+45 kun GOALY PRO yoqildi');

    // Founder Admin inspects /admin dashboard
    const adminRes = await handleTelegramWebhookUpdate(
      {
        message: {
          chat: { id: ADMIN_TG_ID, type: 'private' },
          from: { id: ADMIN_TG_ID, first_name: 'Abbos' },
          text: '/admin',
        },
      },
      deps,
    );
    expect(adminRes.action).toBe('/admin');
    const dashboardText = sent.at(-1)?.text ?? '';
    expect(dashboardText).toContain('FOUNDER ADMIN');
    expect(dashboardText).toContain('Jami foydalanuvchilar:');
    expect(dashboardText).toContain('⭐ 150 Stars');

    // Verify 920055 sees is_pro = true via API, then admin revokes PRO -> is_pro = false
    const env = { DB: db, BOT_TOKEN, JWT_SECRET };
    const dilshod = await authUser(env, 920055, 'Dilshod');
    const beforeRevoke = (await (
      await app.request('/api/v1/billing/plans', { headers: dilshod.headers }, env)
    ).json()) as ApiSuccessResponse<BillingPlansResponse>;
    expect(beforeRevoke.data.is_pro).toBe(true);
    expect(beforeRevoke.data.pro_days_left).toBe(45);

    const revokeRes = await handleTelegramWebhookUpdate(
      {
        message: {
          chat: { id: ADMIN_TG_ID, type: 'private' },
          from: { id: ADMIN_TG_ID, first_name: 'Abbos' },
          text: '/revokepro 920055',
        },
      },
      deps,
    );
    expect(revokeRes.action).toBe('/revokepro');

    const afterRevoke = (await (
      await app.request('/api/v1/billing/plans', { headers: dilshod.headers }, env)
    ).json()) as ApiSuccessResponse<BillingPlansResponse>;
    expect(afterRevoke.data.is_pro).toBe(false);
    expect(afterRevoke.data.pro_days_left).toBe(0);
  });
});
