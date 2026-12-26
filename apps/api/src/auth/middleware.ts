import type { ApiErrorResponse, UserPublic } from '@goaly/shared';
import type { MiddlewareHandler } from 'hono';
import { getD1Database, type D1Row } from '../db/d1.js';
import { createUserRepository } from '../db/repositories.js';
import type { AppEnv } from '../env.js';
import { verifyAccessToken } from './jwt.js';

export function toPublicUser(row: D1Row): UserPublic {
  const proUntil = row.pro_until == null ? null : String(row.pro_until);
  const isPro = proUntil !== null && Date.parse(proUntil) > Date.now();
  return {
    id: String(row.id),
    telegram_id: Number(row.telegram_id),
    first_name: String(row.first_name),
    full_name: row.full_name == null ? null : String(row.full_name),
    age: row.age == null ? null : Number(row.age),
    gender: row.gender === 'male' || row.gender === 'female' ? row.gender : null,
    weight_kg: row.weight_kg == null ? null : Number(row.weight_kg),
    onboarding_completed: Boolean(row.onboarding_completed),
    has_diary_pin: Boolean(row.diary_pin_hash),
    referral_code: row.referral_code == null ? null : String(row.referral_code),
    pro_until: proUntil,
    is_pro: isPro,
    username: row.username == null ? null : String(row.username),
    language_code: String(row.language_code),
    timezone: String(row.timezone),
    reminder_enabled: Boolean(row.reminder_enabled),
    reminder_time_local: String(row.reminder_time_local),
    weekly_summary_enabled: Boolean(row.weekly_summary_enabled),
    weekly_summary_weekday: Number(row.weekly_summary_weekday),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function unauthorized(code: string, message: string): ApiErrorResponse {
  return { ok: false, error: { code, message } };
}

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const jwtSecret = c.env?.JWT_SECRET;
  if (!jwtSecret) {
    return c.json(
      unauthorized('SERVICE_UNAVAILABLE', 'Autentifikatsiya xizmati sozlanmagan.'),
      503,
    );
  }

  const authHeader = c.req.header('Authorization') ?? '';
  const match = /^Bearer\s+([^\s]+)$/i.exec(authHeader.trim());
  if (!match) {
    return c.json(unauthorized('UNAUTHORIZED', 'Bearer token talab qilinadi.'), 401);
  }

  const verified = await verifyAccessToken(match[1]!, jwtSecret);
  if (!verified.ok) {
    return c.json(unauthorized(verified.code, verified.message), 401);
  }

  if (!c.env?.DB) {
    return c.json(unauthorized('SERVICE_UNAVAILABLE', 'Ma’lumotlar bazasi ulanmagan.'), 503);
  }

  const db = getD1Database(c.env);
  const userRow = await createUserRepository(db).findById(verified.claims.sub);
  if (!userRow || Number(userRow.telegram_id) !== verified.claims.tid) {
    return c.json(unauthorized('UNAUTHORIZED', 'Foydalanuvchi sessiyasi yaroqsiz.'), 401);
  }

  c.set('authUser', toPublicUser(userRow));
  c.set('authClaims', verified.claims);
  await next();
};
