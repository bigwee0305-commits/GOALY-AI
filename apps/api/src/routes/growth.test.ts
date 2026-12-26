import type {
  ApiSuccessResponse,
  ClaimReferralResponse,
  DiaryPinStatusResponse,
  GrowthSummaryResponse,
  ListChallengesResponse,
  MutateChallengeResponse,
  NudgeChallengeResponse,
  TelegramAuthResponse,
  VerifyDiaryPinResponse,
} from '@goaly/shared';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../app.js';
import { signTelegramInitData } from '../auth/auth.test.js';
import type { D1Database } from '../db/d1.js';
import { createTestD1 } from '../db/d1.test-helper.js';
import { handleTelegramWebhookUpdate } from '../telegram/webhook-handler.js';

const BOT_TOKEN = '123456789:GROWTH_TEST_BOT_TOKEN';
const JWT_SECRET = 'growth-test-jwt-secret-key-32-chars-minimum';

async function authUser(
  env: { DB: D1Database; BOT_TOKEN: string; JWT_SECRET: string; BOT_USERNAME: string },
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

describe('Viral Growth Engines: Diary PIN, Referral PRO, Buddy Challenges & Bot Deep Links', () => {
  let db: D1Database;
  let close: () => void;

  beforeAll(async () => {
    const testDb = await createTestD1();
    db = testDb.db;
    close = testDb.close;
  });

  afterAll(() => close());

  it('sets, verifies, rejects wrong PIN, and removes Diary PIN securely', async () => {
    const env = { DB: db, BOT_TOKEN, JWT_SECRET, BOT_USERNAME: 'GoalyTestBot' };
    const alice = await authUser(env, 910001, 'Madina');

    // Set PIN
    const setRes = await app.request(
      '/api/v1/diary/pin',
      { method: 'POST', headers: alice.headers, body: JSON.stringify({ pin: '2580' }) },
      env,
    );
    expect(setRes.status).toBe(200);
    const setBody = (await setRes.json()) as ApiSuccessResponse<DiaryPinStatusResponse>;
    expect(setBody.data.has_diary_pin).toBe(true);

    // Wrong PIN -> 403
    const badRes = await app.request(
      '/api/v1/diary/pin/verify',
      { method: 'POST', headers: alice.headers, body: JSON.stringify({ pin: '0000' }) },
      env,
    );
    expect(badRes.status).toBe(403);

    // Correct PIN -> 200 unlocked
    const okRes = await app.request(
      '/api/v1/diary/pin/verify',
      { method: 'POST', headers: alice.headers, body: JSON.stringify({ pin: '2580' }) },
      env,
    );
    expect(okRes.status).toBe(200);
    const okBody = (await okRes.json()) as ApiSuccessResponse<VerifyDiaryPinResponse>;
    expect(okBody.data.unlocked).toBe(true);

    // Remove PIN
    const delRes = await app.request(
      '/api/v1/diary/pin',
      { method: 'DELETE', headers: alice.headers, body: JSON.stringify({ current_pin: '2580' }) },
      env,
    );
    expect(delRes.status).toBe(200);
    const delBody = (await delRes.json()) as ApiSuccessResponse<DiaryPinStatusResponse>;
    expect(delBody.data.has_diary_pin).toBe(false);
  });

  it('awards dual-sided PRO days via referral codes, prevents self/double claims, and runs Buddy Challenges + Nudge + Bot deep links', async () => {
    const env = { DB: db, BOT_TOKEN, JWT_SECRET, BOT_USERNAME: 'GoalyTestBot' };
    const alice = await authUser(env, 910101, 'Abbos');
    const bob = await authUser(env, 910102, 'Sardor');

    // 1. Alice gets referral code
    const summaryRes = await app.request('/api/v1/growth/summary', { headers: alice.headers }, env);
    expect(summaryRes.status).toBe(200);
    const summaryA = (await summaryRes.json()) as ApiSuccessResponse<GrowthSummaryResponse>;
    expect(summaryA.data.referral_code.length).toBeGreaterThanOrEqual(6);
    expect(summaryA.data.invite_url).toBe(`https://t.me/GoalyTestBot?start=ref_${summaryA.data.referral_code}`);

    // 2. Self-referral rejected
    const selfRes = await app.request(
      '/api/v1/growth/claim-referral',
      { method: 'POST', headers: alice.headers, body: JSON.stringify({ code: summaryA.data.referral_code }) },
      env,
    );
    expect(selfRes.status).toBe(400);

    // 3. Bob claims Alice's code -> Bob gets +3d PRO, Alice gets +10d PRO
    const claimRes = await app.request(
      '/api/v1/growth/claim-referral',
      { method: 'POST', headers: bob.headers, body: JSON.stringify({ code: summaryA.data.referral_code }) },
      env,
    );
    expect(claimRes.status).toBe(200);
    const claimBody = (await claimRes.json()) as ApiSuccessResponse<ClaimReferralResponse>;
    expect(claimBody.data.claimed).toBe(true);
    expect(claimBody.data.pro_days_awarded).toBe(3);
    expect(claimBody.data.summary.is_pro).toBe(true);

    // Double-claim is idempotent (no extra days)
    const repeatRes = await app.request(
      '/api/v1/growth/claim-referral',
      { method: 'POST', headers: bob.headers, body: JSON.stringify({ code: summaryA.data.referral_code }) },
      env,
    );
    const repeatBody = (await repeatRes.json()) as ApiSuccessResponse<ClaimReferralResponse>;
    expect(repeatBody.data.claimed).toBe(false);

    // Alice now has referral_count = 1 and is_pro = true (10 days)
    const summaryAAfter = await app.request('/api/v1/growth/summary', { headers: alice.headers }, env);
    const summaryAAfterBody = (await summaryAAfter.json()) as ApiSuccessResponse<GrowthSummaryResponse>;
    expect(summaryAAfterBody.data.referral_count).toBe(1);
    expect(summaryAAfterBody.data.is_pro).toBe(true);
    expect(summaryAAfterBody.data.pro_days_left).toBeGreaterThanOrEqual(9);

    // 4. Alice creates a 21-day Buddy Challenge
    const createChRes = await app.request(
      '/api/v1/challenges',
      {
        method: 'POST',
        headers: alice.headers,
        body: JSON.stringify({ title: '21 kun 2 litr suv', target_days: 21 }),
      },
      env,
    );
    expect(createChRes.status).toBe(201);
    const chCreated = (await createChRes.json()) as ApiSuccessResponse<MutateChallengeResponse>;
    const chalId = chCreated.data.challenge.id;
    const chalCode = chCreated.data.challenge.code;
    expect(chCreated.data.challenge.invite_url).toBe(`https://t.me/GoalyTestBot?start=chal_${chalCode}`);

    // 5. Bob joins via code
    const joinRes = await app.request(
      '/api/v1/challenges/join',
      { method: 'POST', headers: bob.headers, body: JSON.stringify({ code: chalCode }) },
      env,
    );
    expect(joinRes.status).toBe(200);
    const joined = (await joinRes.json()) as ApiSuccessResponse<MutateChallengeResponse>;
    expect(joined.data.challenge.members).toHaveLength(2);

    // 6. Alice checks in today (idempotent)
    const ciRes = await app.request(
      `/api/v1/challenges/${chalId}/check-in`,
      { method: 'POST', headers: alice.headers },
      env,
    );
    expect(ciRes.status).toBe(200);
    const ciBody = (await ciRes.json()) as ApiSuccessResponse<MutateChallengeResponse>;
    expect(ciBody.data.challenge.my_done_today).toBe(true);
    expect(ciBody.data.challenge.my_completed_days).toBe(1);
    expect(ciBody.data.challenge.my_streak_days).toBe(1);

    // 7. Alice nudges Bob (succeeds once, then 429 cooldown)
    const nudgeRes = await app.request(
      `/api/v1/challenges/${chalId}/nudge`,
      { method: 'POST', headers: alice.headers, body: JSON.stringify({ target_user_id: bob.user.id }) },
      env,
    );
    expect(nudgeRes.status).toBe(200);
    const nudgeBody = (await nudgeRes.json()) as ApiSuccessResponse<NudgeChallengeResponse>;
    expect(nudgeBody.data.sent).toBe(true);

    const spamNudge = await app.request(
      `/api/v1/challenges/${chalId}/nudge`,
      { method: 'POST', headers: alice.headers, body: JSON.stringify({ target_user_id: bob.user.id }) },
      env,
    );
    expect(spamNudge.status).toBe(429);

    // 8. Telegram Bot `/start chal_<CODE>` auto-joins User C & notifies Alice
    const sendMessage = vi.fn().mockResolvedValue({ message_id: 1 });
    await handleTelegramWebhookUpdate(
      {
        message: {
          chat: { id: 910103, type: 'private' },
          from: { id: 910103, first_name: 'Jasur', language_code: 'uz' },
          text: `/start chal_${chalCode}`,
        },
      },
      {
        db,
        botApi: {
          sendMessage,
          answerCallbackQuery: vi.fn().mockResolvedValue(true),
          setMyCommands: vi.fn().mockResolvedValue(true),
          setChatMenuButton: vi.fn().mockResolvedValue(true),
        },
        miniAppUrl: 'https://goaly-ai.pages.dev',
      },
    );

    const listAfter = await app.request('/api/v1/challenges', { headers: alice.headers }, env);
    const listBody = (await listAfter.json()) as ApiSuccessResponse<ListChallengesResponse>;
    expect(listBody.data.items[0]?.members).toHaveLength(3);
    expect(sendMessage).toHaveBeenCalledTimes(2); // creator notify + welcome message
  });
});
