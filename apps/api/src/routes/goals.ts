import {
  createGoalSchema,
  createMilestoneSchema,
  listGoalsQuerySchema,
  updateGoalSchema,
  updateMilestoneSchema,
  uuidSchema,
  type ApiSuccessResponse,
  type CreateGoalResponse,
  type DeleteGoalResponse,
  type GoalDetailResponse,
  type GoalSummary,
  type ListGoalsResponse,
  type Milestone,
  type UpdateGoalResponse,
} from '@goaly/shared';
import { Hono } from 'hono';
import { generateAiPlanForGoal } from '../ai/goal-interview.js';
import { requireAuth } from '../auth/middleware.js';
import { getD1Database, type D1Row } from '../db/d1.js';
import {
  createCheckInRepository,
  createGoalRepository,
  createMilestoneRepository,
  createTaskRepository,
} from '../db/repositories.js';
import { resolvePlanningEngine } from '../domain/planner.js';
import { resolveGeminiClient } from './ai.js';
import { FREE_MAX_ACTIVE_GOALS } from './billing.js';
import {
  computeGoalMetrics,
  computeGoalTodayProgress,
  deriveCurrentValue,
  toPublicCheckIn,
  toPublicGoal,
  toPublicMilestone,
  toPublicTask,
} from '../domain/progress.js';
import { getLocalDate } from '../domain/timezone.js';
import type { AppEnv } from '../env.js';
import { apiError, parseJsonBody, zodDetails } from './http-helpers.js';

export const goalRoutes = new Hono<AppEnv>();

goalRoutes.use('/goals', requireAuth);
goalRoutes.use('/goals/*', requireAuth);
goalRoutes.use('/milestones/*', requireAuth);

goalRoutes.get('/goals', async (c) => {
  const rawQuery: Record<string, string> = {};
  for (const [k, v] of Object.entries(c.req.query())) {
    if (v !== undefined && v !== '') rawQuery[k] = v;
  }

  const parsed = listGoalsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'So‘rov parametrlari noto‘g‘ri.', zodDetails(parsed.error));
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const asOfDate = getLocalDate(new Date(), user.timezone);

  const [{ items, next_cursor }, activeTaskCounts, todayCheckInRows] = await Promise.all([
    createGoalRepository(db).listForUser(user.id, parsed.data),
    createTaskRepository(db).countActiveByGoalForUser(user.id),
    createCheckInRepository(db).listActiveByUserDate(user.id, asOfDate),
  ]);

  const todayCheckInsByGoal = new Map<string, ReturnType<typeof toPublicCheckIn>[]>();
  for (const row of todayCheckInRows) {
    const ci = toPublicCheckIn(row);
    const list = todayCheckInsByGoal.get(ci.goal_id) ?? [];
    list.push(ci);
    todayCheckInsByGoal.set(ci.goal_id, list);
  }

  const summaries: GoalSummary[] = items.map((row) => {
    const goal = toPublicGoal(row);
    const metrics = computeGoalMetrics({ goal, asOfDate });
    const todayProgress = computeGoalTodayProgress(
      goal,
      todayCheckInsByGoal.get(goal.id) ?? [],
      asOfDate,
    );
    return {
      ...goal,
      progress_percent: metrics.progress_percent,
      pace_status: metrics.pace_status,
      days_remaining: metrics.days_remaining,
      active_task_count: activeTaskCounts.get(goal.id) ?? 0,
      ...todayProgress,
    };
  });

  const response: ApiSuccessResponse<ListGoalsResponse> = {
    ok: true,
    data: { items: summaries, next_cursor },
  };
  return c.json(response, 200);
});

goalRoutes.post('/goals', async (c) => {
  const json = await parseJsonBody(c);
  if (!json.ok) return json.response;

  const parsed = createGoalSchema.safeParse(json.data);
  if (!parsed.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Maqsad ma’lumotlari noto‘g‘ri.', zodDetails(parsed.error));
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const goalRepo = createGoalRepository(db);
  const milestoneRepo = createMilestoneRepository(db);
  const taskRepo = createTaskRepository(db);

  if (!user.is_pro) {
    const existingGoals = await goalRepo.listAllNonArchivedForUser(user.id);
    const activeCount = existingGoals.filter((g) => String(g.status) === 'active').length;
    if (activeCount >= FREE_MAX_ACTIVE_GOALS) {
      return apiError(
        c,
        403,
        'PRO_REQUIRED',
        `Bepul tarifda ko‘pi bilan ${FREE_MAX_ACTIVE_GOALS} ta faol maqsad bo‘lishi mumkin. Cheksiz maqsadlar uchun GOALY PRO’ga o‘ting yoki 3 ta do‘st taklif qiling!`,
      );
    }
  }

  const data = parsed.data;
  const planGoalInput = {
    title: data.title,
    goal_type: data.goal_type,
    metric_mode: data.metric_mode,
    metric_direction: data.metric_direction,
    unit: data.unit,
    start_value: data.start_value,
    target_value: data.target_value,
    start_date: data.start_date,
    deadline_date: data.deadline_date,
    planning_config: data.planning_config,
  };

  let plan: {
    milestones: Array<{
      title: string;
      sort_order?: number;
      target_value: number | null;
      target_date: string | null;
    }>;
    tasks: Array<{
      title: string;
      recurrence_type: 'once' | 'daily' | 'weekly';
      scheduled_weekdays: number[] | null;
      weekly_target_count: number | null;
      due_date: string | null;
      target_amount: number | null;
      unit: string | null;
      progress_mode: 'cumulative' | 'measurement' | 'habit';
      sort_order?: number;
    }>;
    notices: string[];
  } = { milestones: [], tasks: [], notices: [] };

  if (data.custom_plan) {
    plan = {
      milestones: data.custom_plan.milestones.map((m, idx) => ({
        title: m.title,
        sort_order: idx,
        target_value: m.target_value,
        target_date: m.target_date,
      })),
      tasks: data.custom_plan.tasks.map((t, idx) => ({
        title: t.title,
        recurrence_type: t.recurrence_type,
        scheduled_weekdays: t.scheduled_weekdays,
        weekly_target_count: t.weekly_target_count,
        due_date: t.due_date,
        target_amount: t.target_amount,
        unit: t.unit,
        progress_mode: t.progress_mode,
        sort_order: idx,
      })),
      notices: data.custom_plan.notices,
    };
  } else if (data.auto_plan) {
    if (data.planning_mode === 'ai') {
      plan = await generateAiPlanForGoal(planGoalInput, resolveGeminiClient(c.env));
    } else {
      const engine = resolvePlanningEngine(data.planning_mode);
      if (!engine) {
        return apiError(c, 400, 'INVALID_STATE', 'Rejalashtirish rejimi qo‘llab-quvvatlanmaydi.');
      }
      plan = engine.generatePlan(planGoalInput);
    }
  }

  const now = new Date().toISOString();
  const goalId = crypto.randomUUID();

  const createdGoalRow = await goalRepo.create({
    id: goalId,
    user_id: user.id,
    title: data.title,
    description: data.description,
    goal_type: data.goal_type,
    metric_mode: data.metric_mode,
    metric_direction: data.metric_direction,
    status: 'active',
    priority: data.priority,
    unit: data.unit,
    start_value: data.start_value,
    target_value: data.target_value,
    current_value: data.start_value,
    start_date: data.start_date,
    deadline_date: data.deadline_date,
    planning_mode: data.planning_mode,
    planning_config: data.planning_config ?? {},
    metadata: {},
    created_at: now,
    updated_at: now,
  });

  if (!createdGoalRow) {
    return apiError(c, 500, 'INTERNAL_SERVER_ERROR', 'Maqsadni yaratib bo‘lmadi.');
  }

  try {
    const milestoneRows = await milestoneRepo.createBatch(
      plan.milestones.map((m, idx) => ({
        id: crypto.randomUUID(),
        user_id: user.id,
        goal_id: goalId,
        title: m.title,
        sort_order: m.sort_order ?? idx,
        target_value: m.target_value,
        target_date: m.target_date,
        status: 'pending',
        created_at: now,
        updated_at: now,
      })),
    );

    const taskRows = await taskRepo.createBatch(
      plan.tasks.map((t, idx) => ({
        id: crypto.randomUUID(),
        user_id: user.id,
        goal_id: goalId,
        milestone_id: null,
        title: t.title,
        recurrence_type: t.recurrence_type,
        scheduled_weekdays: t.scheduled_weekdays,
        weekly_target_count: t.weekly_target_count,
        due_date: t.due_date,
        target_amount: t.target_amount,
        unit: t.unit,
        progress_mode: t.progress_mode,
        status: 'active',
        sort_order: t.sort_order ?? idx,
        created_at: now,
        updated_at: now,
      })),
    );

    const response: ApiSuccessResponse<CreateGoalResponse> = {
      ok: true,
      data: {
        goal: toPublicGoal(createdGoalRow),
        milestones: milestoneRows.map((row) => toPublicMilestone(row)),
        tasks: taskRows.filter((row): row is D1Row => row !== null).map((row) => toPublicTask(row)),
        notices: plan.notices,
      },
    };
    return c.json(response, 201);
  } catch (err) {
    await goalRepo.hardDeleteForCleanup(user.id, goalId);
    throw err;
  }
});

goalRoutes.get('/goals/:id', async (c) => {
  const goalId = c.req.param('id');
  if (!uuidSchema.safeParse(goalId).success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'goal_id yaroqli UUID bo‘lishi kerak.');
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const goalRepo = createGoalRepository(db);

  let goalRow = await goalRepo.findByIdForUser(user.id, goalId);
  if (!goalRow) {
    return apiError(c, 404, 'NOT_FOUND', 'Maqsad topilmadi.');
  }

  const [milestoneRows, taskRows, checkInRows] = await Promise.all([
    createMilestoneRepository(db).listByGoalForUser(user.id, goalId),
    createTaskRepository(db).listByGoalForUser(user.id, goalId),
    createCheckInRepository(db).listAllActiveByGoalForUser(user.id, goalId),
  ]);

  let goal = toPublicGoal(goalRow);
  const activeCheckIns = checkInRows.map(toPublicCheckIn);

  // Crash-after-insert drift recovery
  const liveValue = deriveCurrentValue(goal, activeCheckIns);
  if (Math.abs(liveValue - goal.current_value) > 0.001) {
    const healed = await goalRepo.recomputeCurrentValueAtomic(user.id, goalId, {
      now: new Date().toISOString(),
    });
    if (healed) {
      goalRow = healed;
      goal = toPublicGoal(healed);
    }
  }

  const asOfDate = getLocalDate(new Date(), user.timezone);
  const metrics = computeGoalMetrics({ goal, checkIns: activeCheckIns, asOfDate });

  const response: ApiSuccessResponse<GoalDetailResponse> = {
    ok: true,
    data: {
      goal,
      milestones: milestoneRows.map(toPublicMilestone),
      tasks: taskRows.map(toPublicTask),
      recent_check_ins: activeCheckIns.slice(0, 50),
      metrics: {
        progress_percent: metrics.progress_percent,
        pace_status: metrics.pace_status,
        days_remaining: metrics.days_remaining,
        required_daily_rate: metrics.required_daily_rate,
        current_daily_rate: metrics.current_daily_rate,
        streak_days: metrics.streak_days,
        ...(metrics.in_target_band !== undefined ? { in_target_band: metrics.in_target_band } : {}),
      },
    },
  };
  return c.json(response, 200);
});

goalRoutes.patch('/goals/:id', async (c) => {
  const goalId = c.req.param('id');
  if (!uuidSchema.safeParse(goalId).success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'goal_id yaroqli UUID bo‘lishi kerak.');
  }

  const json = await parseJsonBody(c);
  if (!json.ok) return json.response;

  const parsed = updateGoalSchema.safeParse(json.data);
  if (!parsed.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Yangilash ma’lumotlari noto‘g‘ri.', zodDetails(parsed.error));
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const goalRepo = createGoalRepository(db);
  const existingRow = await goalRepo.findByIdForUser(user.id, goalId);
  if (!existingRow) {
    return apiError(c, 404, 'NOT_FOUND', 'Maqsad topilmadi.');
  }

  const existing = toPublicGoal(existingRow);
  const patch = parsed.data;
  const nextTarget = patch.target_value ?? existing.target_value;
  const nextDeadline = patch.deadline_date ?? existing.deadline_date;

  if (nextDeadline < existing.start_date) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'deadline_date start_date dan oldin bo‘lishi mumkin emas.');
  }
  if (existing.metric_direction === 'increase' && nextTarget <= existing.start_value) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'target_value start_value dan katta bo‘lishi kerak.');
  }
  if (existing.metric_direction === 'decrease' && nextTarget >= existing.start_value) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'target_value start_value dan kichik bo‘lishi kerak.');
  }
  if (existing.metric_mode === 'habit' && (nextTarget < 1 || !Number.isInteger(nextTarget))) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'habit rejimida target_value >= 1 butun son bo‘lishi kerak.');
  }

  const now = new Date().toISOString();
  const repoPatch: D1Row = {};
  if (patch.title !== undefined) repoPatch.title = patch.title;
  if (patch.description !== undefined) repoPatch.description = patch.description;
  if (patch.priority !== undefined) repoPatch.priority = patch.priority;
  if (patch.status !== undefined) {
    repoPatch.status = patch.status;
    repoPatch.completed_at = patch.status === 'completed' ? now : null;
  }
  if (patch.target_value !== undefined) repoPatch.target_value = patch.target_value;
  if (patch.deadline_date !== undefined) repoPatch.deadline_date = patch.deadline_date;
  if (patch.planning_config !== undefined) repoPatch.planning_config = patch.planning_config;

  const updatedRow = await goalRepo.updateForUser(user.id, goalId, repoPatch, {
    expectedVersion: Number(existingRow.version ?? 0),
    now,
  });
  if (!updatedRow) {
    return apiError(c, 409, 'CONFLICT', 'Maqsad parallel tarzda o‘zgartirilgan, qayta urinib ko‘ring.');
  }

  const updatedGoal = toPublicGoal(updatedRow);
  let recalculated = false;
  if (patch.recalculate_plan === true) {
    const recalcInput = {
      title: updatedGoal.title,
      goal_type: updatedGoal.goal_type,
      metric_mode: updatedGoal.metric_mode,
      metric_direction: updatedGoal.metric_direction,
      unit: updatedGoal.unit,
      start_value: updatedGoal.start_value,
      target_value: updatedGoal.target_value,
      start_date: updatedGoal.start_date,
      deadline_date: updatedGoal.deadline_date,
      planning_config: updatedGoal.planning_config,
    };
    const plan =
      updatedGoal.planning_mode === 'ai'
        ? await generateAiPlanForGoal(recalcInput, resolveGeminiClient(c.env))
        : resolvePlanningEngine('rule-based')!.generatePlan(recalcInput);
    const milestoneRepo = createMilestoneRepository(db);
    await milestoneRepo.deletePendingByGoalForUser(user.id, goalId, now);
    await milestoneRepo.createBatch(
      plan.milestones.map((m, idx) => ({
        id: crypto.randomUUID(),
        user_id: user.id,
        goal_id: goalId,
        title: m.title,
        sort_order: m.sort_order ?? idx,
        target_value: m.target_value,
        target_date: m.target_date,
        status: 'pending',
        created_at: now,
        updated_at: now,
      })),
    );
    recalculated = true;
  }

  const response: ApiSuccessResponse<UpdateGoalResponse> = {
    ok: true,
    data: { goal: updatedGoal, recalculated },
  };
  return c.json(response, 200);
});

goalRoutes.delete('/goals/:id', async (c) => {
  const goalId = c.req.param('id');
  if (!uuidSchema.safeParse(goalId).success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'goal_id yaroqli UUID bo‘lishi kerak.');
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const now = new Date().toISOString();

  // Parent-first soft delete; check_ins history preserved
  const archived = await createGoalRepository(db).archiveForUser(user.id, goalId, now);
  if (!archived) {
    return apiError(c, 404, 'NOT_FOUND', 'Maqsad topilmadi.');
  }

  await createTaskRepository(db).archiveByGoalForUser(user.id, goalId, now);

  const response: ApiSuccessResponse<DeleteGoalResponse> = {
    ok: true,
    data: {
      id: String(archived.id),
      status: 'archived',
      deleted_at: String(archived.deleted_at),
    },
  };
  return c.json(response, 200);
});

goalRoutes.post('/goals/:id/milestones', async (c) => {
  const goalId = c.req.param('id');
  const json = await parseJsonBody(c);
  if (!json.ok) return json.response;

  const parsed = createMilestoneSchema.safeParse({
    ...(typeof json.data === 'object' && json.data !== null ? json.data : {}),
    goal_id: goalId,
  });
  if (!parsed.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Bosqich ma’lumotlari noto‘g‘ri.', zodDetails(parsed.error));
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const now = new Date().toISOString();
  const created = await createMilestoneRepository(db).createAtomicForUser({
    id: crypto.randomUUID(),
    user_id: user.id,
    goal_id: parsed.data.goal_id,
    title: parsed.data.title,
    sort_order: parsed.data.sort_order,
    target_value: parsed.data.target_value,
    target_date: parsed.data.target_date,
    status: 'pending',
    created_at: now,
    updated_at: now,
  });

  if (!created) {
    return apiError(c, 404, 'NOT_FOUND', 'Maqsad topilmadi.');
  }

  const response: ApiSuccessResponse<{ milestone: Milestone }> = {
    ok: true,
    data: { milestone: toPublicMilestone(created) },
  };
  return c.json(response, 201);
});

goalRoutes.patch('/milestones/:id', async (c) => {
  const milestoneId = c.req.param('id');
  if (!uuidSchema.safeParse(milestoneId).success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'milestone_id yaroqli UUID bo‘lishi kerak.');
  }

  const json = await parseJsonBody(c);
  if (!json.ok) return json.response;

  const parsed = updateMilestoneSchema.safeParse(json.data);
  if (!parsed.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Bosqich yangilash qiymati noto‘g‘ri.', zodDetails(parsed.error));
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const now = new Date().toISOString();
  const repoPatch: D1Row = { ...parsed.data };
  if (parsed.data.status !== undefined) {
    repoPatch.completed_at = parsed.data.status === 'completed' ? now : null;
  }

  const updated = await createMilestoneRepository(db).updateForUser(user.id, milestoneId, repoPatch, now);
  if (!updated) {
    return apiError(c, 404, 'NOT_FOUND', 'Bosqich topilmadi.');
  }

  const response: ApiSuccessResponse<{ milestone: Milestone }> = {
    ok: true,
    data: { milestone: toPublicMilestone(updated) },
  };
  return c.json(response, 200);
});

goalRoutes.delete('/milestones/:id', async (c) => {
  const milestoneId = c.req.param('id');
  if (!uuidSchema.safeParse(milestoneId).success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'milestone_id yaroqli UUID bo‘lishi kerak.');
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const deleted = await createMilestoneRepository(db).deleteForUser(
    user.id,
    milestoneId,
    new Date().toISOString(),
  );
  if (!deleted) {
    return apiError(c, 404, 'NOT_FOUND', 'Bosqich topilmadi.');
  }

  return c.json({ ok: true, data: { id: String(deleted.id), deleted: true } }, 200);
});
