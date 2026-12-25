import {
  telegramAuthRequestSchema,
  updateUserSettingsSchema,
  type ApiErrorResponse,
  type ApiSuccessResponse,
  type TelegramAuthResponse,
  type UpdateUserSettingsResponse,
  type UserPublic,
} from '@goaly/shared';
import { Hono } from 'hono';
import { signAccessToken } from '../auth/jwt.js';
import { requireAuth, toPublicUser } from '../auth/middleware.js';
import { resolveSafeTimezone, verifyTelegramInitData } from '../auth/telegram-init-data.js';
import { getD1Database } from '../db/d1.js';
import { createUserRepository } from '../db/repositories.js';
import type { AppEnv } from '../env.js';

export const authRoutes = new Hono<AppEnv>();

authRoutes.post('/auth/telegram', async (c) => {
  const botToken = c.env?.BOT_TOKEN;
  const jwtSecret = c.env?.JWT_SECRET;
  if (!botToken || !jwtSecret || !c.env?.DB) {
    const payload: ApiErrorResponse = {
      ok: false,
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'Telegram autentifikatsiyasi serverda to‘liq sozlanmagan.',
      },
    };
    return c.json(payload, 503);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    const payload: ApiErrorResponse = {
      ok: false,
      error: { code: 'INVALID_JSON', message: 'So‘rov tanasi yaroqli JSON bo‘lishi kerak.' },
    };
    return c.json(payload, 400);
  }

  const parsed = telegramAuthRequestSchema.safeParse(body);
  if (!parsed.success) {
    const payload: ApiErrorResponse = {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Kirish ma’lumotlari noto‘g‘ri.',
        details: parsed.error.issues.map((issue) => ({
          field: issue.path.join('.') || 'body',
          message: issue.message,
        })),
      },
    };
    return c.json(payload, 400);
  }

  const verified = await verifyTelegramInitData(parsed.data.init_data, botToken);
  if (!verified.ok) {
    const payload: ApiErrorResponse = {
      ok: false,
      error: { code: verified.code, message: verified.message },
    };
    return c.json(payload, 401);
  }

  const db = getD1Database(c.env);
  const now = new Date().toISOString();
  const userRow = await createUserRepository(db).upsertFromTelegramUser({
    id: crypto.randomUUID(),
    telegram_id: verified.data.user.telegram_id,
    first_name: verified.data.user.first_name,
    full_name: verified.data.user.full_name,
    username: verified.data.user.username,
    language_code: verified.data.user.language_code,
    timezone: resolveSafeTimezone(parsed.data.timezone),
    now,
  });

  if (!userRow) {
    const payload: ApiErrorResponse = {
      ok: false,
      error: { code: 'INTERNAL_SERVER_ERROR', message: 'Foydalanuvchini saqlab bo‘lmadi.' },
    };
    return c.json(payload, 500);
  }

  const user = toPublicUser(userRow);
  const signed = await signAccessToken(
    { id: user.id, telegram_id: user.telegram_id },
    jwtSecret,
  );

  const response: ApiSuccessResponse<TelegramAuthResponse> = {
    ok: true,
    data: {
      token: signed.token,
      expires_at: signed.expires_at,
      user,
    },
  };
  return c.json(response, 200);
});

authRoutes.get('/profile', requireAuth, (c) => {
  const user: UserPublic = c.get('authUser');
  const response: ApiSuccessResponse<{ user: UserPublic }> = {
    ok: true,
    data: { user },
  };
  return c.json(response, 200);
});

authRoutes.patch('/profile/settings', requireAuth, async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    const payload: ApiErrorResponse = {
      ok: false,
      error: { code: 'INVALID_JSON', message: 'So‘rov tanasi yaroqli JSON bo‘lishi kerak.' },
    };
    return c.json(payload, 400);
  }

  const parsed = updateUserSettingsSchema.safeParse(body);
  if (!parsed.success) {
    const payload: ApiErrorResponse = {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Sozlamalar qiymati noto‘g‘ri.',
        details: parsed.error.issues.map((issue) => ({
          field: issue.path.join('.') || 'body',
          message: issue.message,
        })),
      },
    };
    return c.json(payload, 400);
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const updated = await createUserRepository(db).updateSettings(
    user.id,
    parsed.data,
    new Date().toISOString(),
  );

  if (!updated) {
    const payload: ApiErrorResponse = {
      ok: false,
      error: { code: 'NOT_FOUND', message: 'Foydalanuvchi topilmadi.' },
    };
    return c.json(payload, 404);
  }

  const response: ApiSuccessResponse<UpdateUserSettingsResponse> = {
    ok: true,
    data: { user: toPublicUser(updated) },
  };
  return c.json(response, 200);
});
