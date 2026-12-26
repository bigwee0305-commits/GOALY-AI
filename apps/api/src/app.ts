import type { ApiErrorResponse } from '@goaly/shared';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { AppEnv } from './env.js';
import { aiRoutes } from './routes/ai.js';
import { authRoutes } from './routes/auth.js';
import { billingRoutes } from './routes/billing.js';
import { checkInRoutes } from './routes/check-ins.js';
import { diaryRoutes } from './routes/diary.js';
import { goalRoutes } from './routes/goals.js';
import { growthRoutes } from './routes/growth.js';
import { healthRoute } from './routes/health.js';
import { statsRoutes } from './routes/stats.js';
import { taskRoutes } from './routes/tasks.js';
import { telegramWebhookRoutes } from './routes/telegram-webhook.js';

export const app = new Hono<AppEnv>();

function resolveCorsOrigin(rawOrigin: string | undefined): string | string[] {
  const trimmed = rawOrigin?.trim();
  if (!trimmed || trimmed === '*') return '*';
  if (!trimmed.includes(',')) return trimmed;
  const list = trimmed
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return list.length > 0 ? list : '*';
}

app.use('*', async (c, next) => {
  const origin = resolveCorsOrigin(c.env?.CORS_ORIGIN);
  const corsMiddleware = cors({
    origin,
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  });

  return corsMiddleware(c, next);
});

app.route('/health', healthRoute);
app.route('/api/v1/health', healthRoute);
app.route('/api/v1', authRoutes);
app.route('/api/v1', goalRoutes);
app.route('/api/v1', taskRoutes);
app.route('/api/v1', checkInRoutes);
app.route('/api/v1', statsRoutes);
app.route('/api/v1', diaryRoutes);
app.route('/api/v1', growthRoutes);
app.route('/api/v1', billingRoutes);
app.route('/api/v1', aiRoutes);
app.route('/api/v1', telegramWebhookRoutes);

app.notFound((c) => {
  const payload: ApiErrorResponse = {
    ok: false,
    error: {
      code: 'NOT_FOUND',
      message: 'Endpoint topilmadi',
    },
  };

  return c.json(payload, 404);
});

app.onError((err, c) => {
  console.error(
    JSON.stringify({
      message: 'unhandled_worker_error',
      path: c.req.path,
      method: c.req.method,
      error: err instanceof Error ? err.name : 'UnknownError',
    }),
  );

  const payload: ApiErrorResponse = {
    ok: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Ichki server xatoligi yuz berdi',
    },
  };

  return c.json(payload, 500);
});
