import {
  statsOverviewQuerySchema,
  type ApiSuccessResponse,
  type DailyStatsPoint,
  type StatsOverviewResponse,
} from '@goaly/shared';
import { Hono } from 'hono';
import { requireAuth } from '../auth/middleware.js';
import { getD1Database, type D1Database } from '../db/d1.js';
import { createCheckInRepository, createGoalRepository } from '../db/repositories.js';
import { computeGoalMetrics, computeStreak, toPublicCheckIn, toPublicGoal } from '../domain/progress.js';
import { addDays, enumerateDates, getLocalDate } from '../domain/timezone.js';
import type { AppEnv } from '../env.js';
import { apiError, zodDetails } from './http-helpers.js';
import { buildTodayTasksResponse } from './tasks.js';

export const statsRoutes = new Hono<AppEnv>();

statsRoutes.use('/stats/*', requireAuth);

const RANGE_TO_DAYS = { '7d': 7, '30d': 30, '90d': 90 } as const;

export async function buildStatsOverview(
  db: D1Database,
  user: { id: string; timezone: string },
  range: '7d' | '30d' | '90d' = '30d',
  now: Date = new Date(),
): Promise<StatsOverviewResponse> {
  const days = RANGE_TO_DAYS[range];
  const todayDate = getLocalDate(now, user.timezone);
  const startDate = addDays(todayDate, -(days - 1));

  const [goalRows, checkInRows, todayData] = await Promise.all([
    createGoalRepository(db).listAllNonArchivedForUser(user.id),
    createCheckInRepository(db).listAllActiveByUser(user.id),
    buildTodayTasksResponse(db, user, { date: todayDate, now }),
  ]);

  const goals = goalRows.map(toPublicGoal);
  const checkIns = checkInRows.map(toPublicCheckIn);

  let activeGoalsCount = 0;
  let completedGoalsCount = 0;
  const paceBreakdown = { ahead: 0, on_track: 0, behind: 0 };

  for (const goal of goals) {
    if (goal.status === 'active') {
      activeGoalsCount += 1;
      const metrics = computeGoalMetrics({ goal, asOfDate: todayDate });
      paceBreakdown[metrics.pace_status] += 1;
    } else if (goal.status === 'completed') {
      completedGoalsCount += 1;
    }
  }

  const streak = computeStreak(checkIns, todayDate);

  const seriesMap = new Map<string, DailyStatsPoint>();
  for (const date of enumerateDates(startDate, todayDate)) {
    seriesMap.set(date, {
      date,
      completed_tasks: 0,
      partial_tasks: 0,
      skipped_tasks: 0,
    });
  }

  for (const ci of checkIns) {
    const point = seriesMap.get(ci.occurred_on);
    if (!point) continue;
    if (ci.status === 'done') point.completed_tasks += 1;
    else if (ci.status === 'partial') point.partial_tasks += 1;
    else if (ci.status === 'skipped') point.skipped_tasks += 1;
  }

  const todayTotal = todayData.summary.total;
  const todayCompleted = todayData.summary.completed;
  const completionRate =
    todayTotal > 0 ? Math.round((todayCompleted / todayTotal) * 10000) / 100 : 0;

  return {
    timezone: user.timezone,
    active_goals_count: activeGoalsCount,
    completed_goals_count: completedGoalsCount,
    today: {
      completed: todayCompleted,
      total: todayTotal,
      completion_rate: completionRate,
    },
    streak,
    goals_pace_breakdown: paceBreakdown,
    daily_series: Array.from(seriesMap.values()),
  };
}

statsRoutes.get('/stats/overview', async (c) => {
  const rawQuery: Record<string, string> = {};
  const rangeParam = c.req.query('range');
  if (rangeParam !== undefined && rangeParam !== '') rawQuery.range = rangeParam;

  const parsed = statsOverviewQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Statistika davri noto‘g‘ri.', zodDetails(parsed.error));
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const data = await buildStatsOverview(db, user, parsed.data.range);

  const response: ApiSuccessResponse<StatsOverviewResponse> = { ok: true, data };
  return c.json(response, 200);
});
