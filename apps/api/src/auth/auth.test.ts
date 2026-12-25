import type {
  ApiErrorResponse,
  ApiSuccessResponse,
  TelegramAuthResponse,
  UpdateUserSettingsResponse,
  UserPublic,
} from '@goaly/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../app.js';
import type { D1Database } from '../db/d1.js';
import { createTestD1 } from '../db/d1.test-helper.js';
import { bytesToHex, hmacSha256, utf8ToBytes } from './crypto.js';
import { JWT_TTL_SECONDS, signAccessToken, verifyAccessToken } from './jwt.js';
import { verifyTelegramInitData } from './telegram-init-data.js';

const TEST_BOT_TOKEN = '123456789:TEST_BOT_SECRET_TOKEN_FOR_UNIT_TESTS';
const TEST_JWT_SECRET = 'test-jwt-secret-key-at-least-32-chars-long';

export async function signTelegramInitData(
  params: Record<string, string>,
  botToken: string = TEST_BOT_TOKEN,
): Promise<string> {
  const sorted = Object.entries(params)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secretKey = await hmacSha256(utf8ToBytes('WebAppData'), utf8ToBytes(botToken));
  const hash = bytesToHex(await hmacSha256(secretKey, utf8ToBytes(sorted)));
  const search = new URLSearchParams({ ...params, hash });
  return search.toString();
}

describe('Telegram initData HMAC-SHA256 verification', () => {
  it('accepts valid signed initData and extracts sanitized user profile', async () => {
    const nowMs = Date.UTC(2026, 11, 25, 10, 0, 0);
    const authDate = String(Math.floor(nowMs / 1000) - 30);
    const initData = await signTelegramInitData({
      auth_date: authDate,
      query_id: 'AAHdF6IQAAAAAN0XohDhrOrc',
      user: JSON.stringify({
        id: 777001,
        first_name: 'Abbos',
        last_name: 'Akbaraliyev',
        username: 'abbos_dev',
        language_code: 'UZ',
      }),
    });

    const result = await verifyTelegramInitData(initData, TEST_BOT_TOKEN, { nowMs });
    expect(result).toEqual({
      ok: true,
      data: {
        user: {
          telegram_id: 777001,
          first_name: 'Abbos',
          full_name: 'Abbos Akbaraliyev',
          username: 'abbos_dev',
          language_code: 'uz',
        },
        auth_date: Number(authDate),
        query_id: 'AAHdF6IQAAAAAN0XohDhrOrc',
      },
    });
  });

  it('rejects tampered hash, wrong bot token, expired auth_date, and future auth_date', async () => {
    const nowMs = Date.UTC(2026, 11, 25, 10, 0, 0);
    const validNow = String(Math.floor(nowMs / 1000) - 10);
    const userJson = JSON.stringify({ id: 777002, first_name: 'Bob' });

    const valid = await signTelegramInitData({ auth_date: validNow, user: userJson });
    expect((await verifyTelegramInitData(valid, 'wrong-token', { nowMs })).ok).toBe(false);

    const tampered = valid.replace('Bob', 'Eve');
    expect((await verifyTelegramInitData(tampered, TEST_BOT_TOKEN, { nowMs })).ok).toBe(false);

    const expired = await signTelegramInitData({
      auth_date: String(Math.floor(nowMs / 1000) - 600),
      user: userJson,
    });
    expect(await verifyTelegramInitData(expired, TEST_BOT_TOKEN, { nowMs })).toMatchObject({
      ok: false,
      code: 'EXPIRED_INIT_DATA',
    });

    const future = await signTelegramInitData({
      auth_date: String(Math.floor(nowMs / 1000) + 180),
      user: userJson,
    });
    expect(await verifyTelegramInitData(future, TEST_BOT_TOKEN, { nowMs })).toMatchObject({
      ok: false,
      code: 'INVALID_INIT_DATA',
    });
  });
});

describe('12-hour HS256 JWT signing and verification', () => {
  it('signs and verifies a 12-hour token and rejects tampered or expired tokens', async () => {
    const nowMs = Date.UTC(2026, 11, 25, 10, 0, 0);
    const signed = await signAccessToken(
      { id: '00000000-0000-4000-8000-000000000010', telegram_id: 777010 },
      TEST_JWT_SECRET,
      { nowMs },
    );

    expect(signed.claims.exp - signed.claims.iat).toBe(JWT_TTL_SECONDS);
    expect(await verifyAccessToken(signed.token, TEST_JWT_SECRET, { nowMs })).toMatchObject({
      ok: true,
      claims: { sub: '00000000-0000-4000-8000-000000000010', tid: 777010 },
    });

    // Wrong secret
    expect(await verifyAccessToken(signed.token, 'other-secret-value-long', { nowMs })).toMatchObject({
      ok: false,
      code: 'INVALID_TOKEN',
    });

    // Tampered payload
    const [h, p, s] = signed.token.split('.');
    expect(await verifyAccessToken(`${h}.${p}x.${s}`, TEST_JWT_SECRET, { nowMs })).toMatchObject({
      ok: false,
      code: 'INVALID_TOKEN',
    });

    // Expired after 12h + 1s
    expect(
      await verifyAccessToken(signed.token, TEST_JWT_SECRET, {
        nowMs: nowMs + (JWT_TTL_SECONDS + 1) * 1000,
      }),
    ).toMatchObject({
      ok: false,
      code: 'EXPIRED_TOKEN',
    });
  });
});

describe('HTTP /api/v1/auth/telegram and /api/v1/profile endpoints against D1', () => {
  let db: D1Database;
  let close: () => void;

  beforeAll(async () => {
    const testDb = await createTestD1();
    db = testDb.db;
    close = testDb.close;
  });

  afterAll(() => close());

  it('authenticates via Telegram initData, returns JWT, reads profile, and updates settings', async () => {
    const env = { DB: db, BOT_TOKEN: TEST_BOT_TOKEN, JWT_SECRET: TEST_JWT_SECRET };
    const authDate = String(Math.floor(Date.now() / 1000) - 5);
    const initData = await signTelegramInitData({
      auth_date: authDate,
      user: JSON.stringify({ id: 888001, first_name: 'Dilnoza', username: 'dilnoza_uz', language_code: 'uz' }),
    });

    // 1. Exchange initData for 12h JWT
    const authRes = await app.request(
      '/api/v1/auth/telegram',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ init_data: initData, timezone: 'Asia/Samarkand' }),
      },
      env,
    );
    expect(authRes.status).toBe(200);
    const authBody = (await authRes.json()) as ApiSuccessResponse<TelegramAuthResponse>;
    expect(authBody.ok).toBe(true);
    expect(authBody.data.token.split('.')).toHaveLength(3);
    expect(authBody.data.user).toMatchObject({
      telegram_id: 888001,
      first_name: 'Dilnoza',
      full_name: 'Dilnoza',
      onboarding_completed: false,
      username: 'dilnoza_uz',
      timezone: 'Asia/Samarkand',
    });

    // 2. Unauthenticated request to /api/v1/profile fails with 401
    const unauthRes = await app.request('/api/v1/profile', undefined, env);
    expect(unauthRes.status).toBe(401);

    // 3. Authenticated GET /api/v1/profile returns current user
    const profileRes = await app.request(
      '/api/v1/profile',
      { headers: { Authorization: `Bearer ${authBody.data.token}` } },
      env,
    );
    expect(profileRes.status).toBe(200);
    const profileBody = (await profileRes.json()) as ApiSuccessResponse<{ user: UserPublic }>;
    expect(profileBody.data.user.id).toBe(authBody.data.user.id);

    // 4. PATCH /api/v1/profile/settings persists personal profile & reminder updates
    const patchRes = await app.request(
      '/api/v1/profile/settings',
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authBody.data.token}`,
        },
        body: JSON.stringify({
          full_name: 'Dilnoza Karimova',
          age: 26,
          gender: 'female',
          weight_kg: 58.5,
          onboarding_completed: true,
          reminder_enabled: false,
          reminder_time_local: '08:30',
          weekly_summary_weekday: 5,
        }),
      },
      env,
    );
    expect(patchRes.status).toBe(200);
    const patchBody = (await patchRes.json()) as ApiSuccessResponse<UpdateUserSettingsResponse>;
    expect(patchBody.data.user).toMatchObject({
      full_name: 'Dilnoza Karimova',
      age: 26,
      gender: 'female',
      weight_kg: 58.5,
      onboarding_completed: true,
      reminder_enabled: false,
      reminder_time_local: '08:30',
      weekly_summary_weekday: 5,
    });

    // 4b. Re-authenticating via Telegram preserves user's edited full_name and onboarding status
    const reAuthRes = await app.request(
      '/api/v1/auth/telegram',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ init_data: initData }),
      },
      env,
    );
    expect(reAuthRes.status).toBe(200);
    const reAuthBody = (await reAuthRes.json()) as ApiSuccessResponse<TelegramAuthResponse>;
    expect(reAuthBody.data.user).toMatchObject({
      full_name: 'Dilnoza Karimova',
      age: 26,
      gender: 'female',
      weight_kg: 58.5,
      onboarding_completed: true,
    });

    // 5. Invalid timezone rejected with 400
    const badPatch = await app.request(
      '/api/v1/profile/settings',
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authBody.data.token}`,
        },
        body: JSON.stringify({ timezone: 'Etc/GMT+5' }),
      },
      env,
    );
    expect(badPatch.status).toBe(400);
    const badBody = (await badPatch.json()) as ApiErrorResponse;
    expect(badBody.error.code).toBe('VALIDATION_ERROR');
  });
});
