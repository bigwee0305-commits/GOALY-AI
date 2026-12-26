import {
  aiCoachRequestSchema,
  aiGoalInterviewRequestSchema,
  type AiCoachResponse,
  type AiGoalInterviewResponse,
  type ApiSuccessResponse,
} from '@goaly/shared';
import { Hono } from 'hono';
import { generateAiCoachAdvice } from '../ai/coach.js';
import { createGeminiClient, type GeminiClient } from '../ai/gemini-client.js';
import { runGoalInterview } from '../ai/goal-interview.js';
import { requireAuth } from '../auth/middleware.js';
import { getD1Database } from '../db/d1.js';
import { createBillingRepository } from '../db/repositories.js';
import { getLocalDate } from '../domain/timezone.js';
import type { AppBindings, AppEnv } from '../env.js';
import { FREE_MAX_DAILY_AI_REQUESTS } from './billing.js';
import { apiError, parseJsonBody, zodDetails } from './http-helpers.js';

export const aiRoutes = new Hono<AppEnv>();

aiRoutes.use('/ai/*', requireAuth);

export function resolveGeminiClient(env: AppBindings | undefined): GeminiClient | null {
  const apiKey = env?.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return createGeminiClient({
    apiKey,
    model: env?.GEMINI_MODEL,
    fetchImpl: env?.GEMINI_FETCH ?? fetch,
  });
}

aiRoutes.post('/ai/goal-interview', async (c) => {
  const json = await parseJsonBody(c);
  if (!json.ok) return json.response;

  const parsed = aiGoalInterviewRequestSchema.safeParse(json.data);
  if (!parsed.success) {
    return apiError(
      c,
      400,
      'VALIDATION_ERROR',
      'AI suhbat so‘rovi noto‘g‘ri.',
      zodDetails(parsed.error),
    );
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const now = new Date();
  const todayDate = getLocalDate(now, user.timezone);
  const billingRepo = createBillingRepository(db);

  if (!user.is_pro) {
    const used = await billingRepo.getAiUsageToday(user.id, todayDate);
    if (used >= FREE_MAX_DAILY_AI_REQUESTS) {
      return apiError(
        c,
        403,
        'PRO_REQUIRED',
        `Bepul tarifda kuniga ${FREE_MAX_DAILY_AI_REQUESTS} ta AI so‘rov mavjud. Cheksiz Gemini AI uchun GOALY PRO’ga o‘ting!`,
      );
    }
  }

  const geminiClient = resolveGeminiClient(c.env);

  const data = await runGoalInterview({
    messages: parsed.data.messages,
    todayDate,
    languageCode: user.language_code,
    geminiClient,
  });

  await billingRepo.incrementAiUsageToday(user.id, todayDate, now.toISOString());

  const response: ApiSuccessResponse<AiGoalInterviewResponse> = {
    ok: true,
    data,
  };
  return c.json(response, 200);
});

aiRoutes.post('/ai/coach', async (c) => {
  let rawBody: unknown = {};
  const contentType = c.req.header('content-type') ?? '';
  if (contentType.includes('application/json')) {
    const json = await parseJsonBody(c);
    if (!json.ok) return json.response;
    rawBody = json.data;
  }

  const parsed = aiCoachRequestSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    return apiError(
      c,
      400,
      'VALIDATION_ERROR',
      'AI murabbiy parametrlari noto‘g‘ri.',
      zodDetails(parsed.error),
    );
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const now = new Date();
  const todayDate = getLocalDate(now, user.timezone);
  const billingRepo = createBillingRepository(db);

  if (!user.is_pro) {
    const used = await billingRepo.getAiUsageToday(user.id, todayDate);
    if (used >= FREE_MAX_DAILY_AI_REQUESTS) {
      return apiError(
        c,
        403,
        'PRO_REQUIRED',
        `Bepul tarifda kuniga ${FREE_MAX_DAILY_AI_REQUESTS} ta AI so‘rov mavjud. Cheksiz Gemini AI murabbiy uchun GOALY PRO’ga o‘ting!`,
      );
    }
  }

  const geminiClient = resolveGeminiClient(c.env);

  const data = await generateAiCoachAdvice({
    db,
    user,
    focus: parsed.data.focus,
    geminiClient,
  });

  await billingRepo.incrementAiUsageToday(user.id, todayDate, now.toISOString());

  const response: ApiSuccessResponse<AiCoachResponse> = {
    ok: true,
    data,
  };
  return c.json(response, 200);
});
