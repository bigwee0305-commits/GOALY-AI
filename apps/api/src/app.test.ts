import type { ApiErrorResponse, ApiSuccessResponse, HealthResponse } from '@goaly/shared';
import { describe, expect, it } from 'vitest';
import { app } from './app.js';

describe('GOALY API skeleton', () => {
  it('returns ok on GET /health', async () => {
    const res = await app.request('/health');
    expect(res.status).toBe(200);

    const body = (await res.json()) as ApiSuccessResponse<HealthResponse>;
    expect(body.ok).toBe(true);
    expect(body.data.status).toBe('ok');
    expect(body.data.service).toBe('GOALY AI');
    expect(body.data.version).toBe('v1');
  });

  it('returns ok on GET /api/v1/health with env binding', async () => {
    const res = await app.request('/api/v1/health', undefined, { APP_ENV: 'test' });
    expect(res.status).toBe(200);

    const body = (await res.json()) as ApiSuccessResponse<HealthResponse>;
    expect(body.ok).toBe(true);
    expect(body.data.environment).toBe('test');
  });

  it('returns typed 404 error on unknown route', async () => {
    const res = await app.request('/api/v1/unknown');
    expect(res.status).toBe(404);

    const body = (await res.json()) as ApiErrorResponse;
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe('NOT_FOUND');
  });
});
