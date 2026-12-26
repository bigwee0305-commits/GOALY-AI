import {
  createStarsInvoiceSchema,
  type ApiSuccessResponse,
  type BillingPlansResponse,
  type CreateStarsInvoiceResponse,
  type ProPlanId,
  type ProPlanOption,
} from '@goaly/shared';
import { Hono } from 'hono';
import { requireAuth } from '../auth/middleware.js';
import { getD1Database } from '../db/d1.js';
import {
  createBillingRepository,
  createGoalRepository,
  createUserRepository,
} from '../db/repositories.js';
import { getLocalDate } from '../domain/timezone.js';
import type { AppEnv } from '../env.js';
import { createWorkerTelegramApi } from '../telegram/bot-api.js';
import { apiError, parseJsonBody, zodDetails } from './http-helpers.js';

export const FREE_MAX_ACTIVE_GOALS = 5;
export const FREE_MAX_DAILY_AI_REQUESTS = 5;

export const PRO_PLANS: readonly ProPlanOption[] = [
  {
    id: 'pro_monthly',
    title: 'GOALY PRO — 1 oy',
    duration_days: 30,
    stars_price: 150,
    uzs_price_label: '29 000 so‘m',
    badge: 'Ommabop',
  },
  {
    id: 'pro_yearly',
    title: 'GOALY PRO — 1 yil',
    duration_days: 365,
    stars_price: 990,
    uzs_price_label: '199 000 so‘m',
    badge: '45% tejash',
  },
] as const;

export function getProPlan(planId: string): ProPlanOption | undefined {
  return PRO_PLANS.find((p) => p.id === planId);
}

export function buildStarsPayload(planId: ProPlanId, userId: string): string {
  return `pro:${planId}:${userId}:${crypto.randomUUID().slice(0, 8)}`;
}

export function parseStarsPayload(
  payload: string | undefined,
): { planId: ProPlanId; userId: string } | null {
  if (typeof payload !== 'string') return null;
  const parts = payload.split(':');
  if (parts.length < 3 || parts[0] !== 'pro') return null;
  const planId = parts[1];
  const userId = parts[2];
  if ((planId !== 'pro_monthly' && planId !== 'pro_yearly') || !userId || userId.length < 10) {
    return null;
  }
  return { planId, userId };
}

export const billingRoutes = new Hono<AppEnv>();

billingRoutes.use('/billing/*', requireAuth);

billingRoutes.get('/billing/plans', async (c) => {
  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const now = new Date();
  const todayDate = getLocalDate(now, user.timezone);

  const [userRow, goals, todayAiRequests] = await Promise.all([
    createUserRepository(db).findById(user.id),
    createGoalRepository(db).listAllNonArchivedForUser(user.id),
    createBillingRepository(db).getAiUsageToday(user.id, todayDate),
  ]);

  const activeGoalsCount = goals.filter((g) => String(g.status) === 'active').length;
  const proUntil = userRow?.pro_until ? String(userRow.pro_until) : null;
  const expMs = proUntil ? Date.parse(proUntil) : 0;
  const isPro = Boolean(proUntil && Number.isFinite(expMs) && expMs > now.getTime());
  const proDaysLeft = isPro ? Math.max(1, Math.ceil((expMs - now.getTime()) / 86_400_000)) : 0;
  const supportUsername = c.env?.SUPPORT_USERNAME?.trim().replace(/^@/, '') || null;

  const response: ApiSuccessResponse<BillingPlansResponse> = {
    ok: true,
    data: {
      is_pro: isPro,
      pro_until: isPro ? proUntil : null,
      pro_days_left: proDaysLeft,
      free_limits: {
        max_active_goals: FREE_MAX_ACTIVE_GOALS,
        max_daily_ai_requests: FREE_MAX_DAILY_AI_REQUESTS,
      },
      usage: {
        active_goals_count: activeGoalsCount,
        today_ai_requests: todayAiRequests,
      },
      stars_enabled: Boolean(c.env?.BOT_TOKEN?.trim()),
      support_username: supportUsername,
      plans: [...PRO_PLANS],
    },
  };
  return c.json(response, 200);
});

billingRoutes.post('/billing/stars-invoice', async (c) => {
  const botToken = c.env?.BOT_TOKEN?.trim();
  if (!botToken) {
    return apiError(
      c,
      503,
      'SERVICE_UNAVAILABLE',
      'Telegram Stars to‘lovi hozircha serverda sozlanmagan.',
    );
  }

  const json = await parseJsonBody(c);
  if (!json.ok) return json.response;

  const parsed = createStarsInvoiceSchema.safeParse(json.data);
  if (!parsed.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Tarif tanlovi noto‘g‘ri.', zodDetails(parsed.error));
  }

  const plan = getProPlan(parsed.data.plan_id);
  if (!plan) {
    return apiError(c, 404, 'NOT_FOUND', 'Tarif topilmadi.');
  }

  const user = c.get('authUser');
  const botApi = createWorkerTelegramApi(botToken, c.env?.TELEGRAM_FETCH ?? fetch);
  if (!botApi.createInvoiceLink) {
    return apiError(c, 503, 'SERVICE_UNAVAILABLE', 'Invoice yaratib bo‘lmadi.');
  }

  try {
    const invoiceUrl = await botApi.createInvoiceLink({
      title: plan.title,
      description: `Cheksiz maqsadlar, cheksiz Gemini AI murabbiy va ${plan.duration_days} kunlik GOALY PRO imkoniyatlari`,
      payload: buildStarsPayload(plan.id, user.id),
      currency: 'XTR',
      prices: [{ label: plan.title, amount: plan.stars_price }],
      provider_token: '',
    });

    const response: ApiSuccessResponse<CreateStarsInvoiceResponse> = {
      ok: true,
      data: {
        plan_id: plan.id,
        invoice_url: invoiceUrl,
        stars_price: plan.stars_price,
        duration_days: plan.duration_days,
      },
    };
    return c.json(response, 200);
  } catch {
    return apiError(
      c,
      502,
      'UPSTREAM_ERROR',
      'Telegram Stars to‘lov havolasini yaratib bo‘lmadi. Birozdan so‘ng qayta urinib ko‘ring.',
    );
  }
});
