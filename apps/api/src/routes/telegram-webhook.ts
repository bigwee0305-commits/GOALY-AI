import type { ApiErrorResponse } from '@goaly/shared';
import { Hono } from 'hono';
import { timingSafeEqualStrings } from '../auth/crypto.js';
import { getD1Database } from '../db/d1.js';
import type { AppEnv } from '../env.js';
import { createWorkerTelegramApi } from '../telegram/bot-api.js';
import { handleTelegramWebhookUpdate, type TelegramUpdate } from '../telegram/webhook-handler.js';
import { resolveGeminiClient } from './ai.js';

export const telegramWebhookRoutes = new Hono<AppEnv>();

telegramWebhookRoutes.post('/telegram/webhook', async (c) => {
  const expectedSecret = c.env?.TELEGRAM_WEBHOOK_SECRET?.trim();
  const botToken = c.env?.BOT_TOKEN?.trim();
  if (!expectedSecret || !botToken || !c.env?.DB) {
    const payload: ApiErrorResponse = {
      ok: false,
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'Telegram webhook serverda to‘liq sozlanmagan.',
      },
    };
    return c.json(payload, 503);
  }

  const providedSecret = c.req.header('X-Telegram-Bot-Api-Secret-Token') ?? '';
  const validSecret = providedSecret.length > 0 && (await timingSafeEqualStrings(providedSecret, expectedSecret));
  if (!validSecret) {
    const payload: ApiErrorResponse = {
      ok: false,
      error: { code: 'UNAUTHORIZED', message: 'Webhook secret token noto‘g‘ri.' },
    };
    return c.json(payload, 401);
  }

  let update: unknown;
  try {
    update = await c.req.json();
  } catch {
    const payload: ApiErrorResponse = {
      ok: false,
      error: { code: 'INVALID_JSON', message: 'Webhook tanasi yaroqli JSON bo‘lishi kerak.' },
    };
    return c.json(payload, 400);
  }

  if (typeof update !== 'object' || update === null || Array.isArray(update)) {
    const payload: ApiErrorResponse = {
      ok: false,
      error: { code: 'VALIDATION_ERROR', message: 'Telegram update obyekti kutilgan.' },
    };
    return c.json(payload, 400);
  }

  const db = getD1Database(c.env);
  const botApi = createWorkerTelegramApi(botToken, c.env.TELEGRAM_FETCH ?? fetch);
  const geminiClient = resolveGeminiClient(c.env);
  const result = await handleTelegramWebhookUpdate(update as TelegramUpdate, {
    db,
    botApi,
    miniAppUrl: c.env.MINI_APP_URL ?? null,
    geminiClient,
    adminTelegramIds: c.env.ADMIN_TELEGRAM_IDS ?? null,
  });

  return c.json({ ok: true, data: result }, 200);
});
