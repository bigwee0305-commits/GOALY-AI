import type { ApiErrorResponse } from '@goaly/shared';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { AppBindings } from './env.js';
import { healthRoute } from './routes/health.js';

export const app = new Hono<{ Bindings: AppBindings }>();

app.use('*', async (c, next) => {
  const origin = c.env?.CORS_ORIGIN ?? '*';
  const corsMiddleware = cors({
    origin,
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  });

  return corsMiddleware(c, next);
});

app.route('/health', healthRoute);
app.route('/api/v1/health', healthRoute);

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

app.onError((_err, c) => {
  const payload: ApiErrorResponse = {
    ok: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Ichki server xatoligi yuz berdi',
    },
  };

  return c.json(payload, 500);
});
