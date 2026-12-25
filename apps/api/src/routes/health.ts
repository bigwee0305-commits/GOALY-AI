import { API_VERSION, APP_NAME, type ApiSuccessResponse, type HealthResponse } from '@goaly/shared';
import { Hono } from 'hono';
import type { AppEnv } from '../env.js';

export const healthRoute = new Hono<AppEnv>();

healthRoute.get('/', (c) => {
  const payload: ApiSuccessResponse<HealthResponse> = {
    ok: true,
    data: {
      status: 'ok',
      service: APP_NAME,
      version: API_VERSION,
      environment: c.env?.APP_ENV ?? 'development',
      timestamp: new Date().toISOString(),
    },
  };

  return c.json(payload, 200);
});
