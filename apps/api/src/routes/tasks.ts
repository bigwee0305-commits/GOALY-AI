import {
  createTaskSchema,
  todayTasksQuerySchema,
  updateTaskSchema,
  uuidSchema,
  type ApiSuccessResponse,
  type CheckIn,
  type Task,
  type TodayTaskItem,
  type TodayTasksResponse,
  type UserPublic,
} from '@goaly/shared';
import { Hono } from 'hono';
import { requireAuth } from '../auth/middleware.js';
import { decodeJson } from '../db/codecs.js';
import { getD1Database, type D1Database, type D1Row } from '../db/d1.js';
import { createCheckInRepository, createTaskRepository } from '../db/repositories.js';
import { toPublicCheckIn, toPublicTask } from '../domain/progress.js';
import { getIsoWeekday, getLocalDate } from '../domain/timezone.js';
import type { AppEnv } from '../env.js';
import { apiError, parseJsonBody, zodDetails } from './http-helpers.js';

export const taskRoutes = new Hono<AppEnv>();

taskRoutes.use('/tasks', requireAuth);
taskRoutes.use('/tasks/*', requireAuth);

export async function buildTodayTasksResponse(
  db: D1Database,
  user: Pick<UserPublic, 'id' | 'timezone'>,
  options: { date?: string; goal_id?: string; now?: Date } = {},
): Promise<TodayTasksResponse> {
  const targetDate = options.date ?? getLocalDate(options.now ?? new Date(), user.timezone);
  const weekday = getIsoWeekday(targetDate);

  const [rawTasks, checkInRows] = await Promise.all([
    createTaskRepository(db).listActiveWithGoalForUser(user.id, { goalId: options.goal_id }),
    createCheckInRepository(db).listActiveByUserDate(user.id, targetDate),
  ]);

  const byTask = new Map<string, CheckIn[]>();
  const byGoalDirect = new Map<string, CheckIn[]>();
  for (const row of checkInRows) {
    const checkIn = toPublicCheckIn(row);
    if (checkIn.task_id) {
      const list = byTask.get(checkIn.task_id) ?? [];
      list.push(checkIn);
      byTask.set(checkIn.task_id, list);
    } else {
      const list = byGoalDirect.get(checkIn.goal_id) ?? [];
      list.push(checkIn);
      byGoalDirect.set(checkIn.goal_id, list);
    }
  }

  const items: TodayTaskItem[] = [];
  let completedCount = 0;

  for (const row of rawTasks) {
    const rec = String(row.recurrence_type) as Task['recurrence_type'];
    const dueDate = row.due_date == null ? null : String(row.due_date);
    const weekdays = decodeJson<number[] | null>(row.scheduled_weekdays, null);

    let scheduled = false;
    if (rec === 'daily') {
      scheduled = true;
    } else if (rec === 'weekly') {
      scheduled = !weekdays || weekdays.length === 0 || weekdays.includes(weekday);
    } else if (rec === 'once') {
      scheduled = dueDate === null || dueDate <= targetDate;
    }
    if (!scheduled) continue;

    const id = String(row.id);
    const goalId = String(row.goal_id);
    const taskSpecific = byTask.get(id) ?? [];
    const todayCheckIns =
      taskSpecific.length > 0 ? taskSpecific : (byGoalDirect.get(goalId) ?? []);
    const totalDelta =
      Math.round(todayCheckIns.reduce((sum, item) => sum + Number(item.value_delta ?? 0), 0) * 100) /
      100;
    const progressMode = String(row.progress_mode) as Task['progress_mode'];
    const targetAmount = row.target_amount == null ? null : Number(row.target_amount);
    const hasProgress = todayCheckIns.some((ci) => ci.status === 'done' || ci.status === 'partial');
    const isCompleted =
      hasProgress &&
      (progressMode !== 'cumulative' || targetAmount === null || totalDelta >= targetAmount);
    if (isCompleted) completedCount += 1;

    items.push({
      id,
      goal_id: String(row.goal_id),
      goal_title: String(row.goal_title ?? ''),
      title: String(row.title),
      recurrence_type: rec,
      progress_mode: progressMode,
      target_amount: targetAmount,
      unit: row.unit == null ? null : String(row.unit),
      due_date: dueDate,
      is_overdue: Boolean(dueDate && dueDate < targetDate && !isCompleted),
      today_check_ins: todayCheckIns,
      today_total_delta: totalDelta,
    });
  }

  return {
    date: targetDate,
    timezone: user.timezone,
    summary: {
      total: items.length,
      completed: completedCount,
      remaining: Math.max(0, items.length - completedCount),
    },
    items,
  };
}

taskRoutes.get('/tasks/today', async (c) => {
  const rawQuery: Record<string, string> = {};
  for (const [k, v] of Object.entries(c.req.query())) {
    if (v !== undefined && v !== '') rawQuery[k] = v;
  }

  const parsed = todayTasksQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'So‘rov parametrlari noto‘g‘ri.', zodDetails(parsed.error));
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const data = await buildTodayTasksResponse(db, user, parsed.data);

  const response: ApiSuccessResponse<TodayTasksResponse> = { ok: true, data };
  return c.json(response, 200);
});

taskRoutes.post('/tasks', async (c) => {
  const json = await parseJsonBody(c);
  if (!json.ok) return json.response;

  const parsed = createTaskSchema.safeParse(json.data);
  if (!parsed.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Vazifa ma’lumotlari noto‘g‘ri.', zodDetails(parsed.error));
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const now = new Date().toISOString();

  const created = await createTaskRepository(db).createAtomicForUser({
    id: crypto.randomUUID(),
    user_id: user.id,
    goal_id: parsed.data.goal_id,
    milestone_id: parsed.data.milestone_id,
    title: parsed.data.title,
    recurrence_type: parsed.data.recurrence_type,
    scheduled_weekdays: parsed.data.scheduled_weekdays,
    weekly_target_count: parsed.data.weekly_target_count,
    due_date: parsed.data.due_date,
    target_amount: parsed.data.target_amount,
    unit: parsed.data.unit,
    progress_mode: parsed.data.progress_mode,
    status: 'active',
    sort_order: parsed.data.sort_order,
    created_at: now,
    updated_at: now,
  });

  if (!created) {
    return apiError(c, 404, 'NOT_FOUND', 'Bog‘langan maqsad yoki bosqich topilmadi.');
  }

  const response: ApiSuccessResponse<{ task: Task }> = {
    ok: true,
    data: { task: toPublicTask(created) },
  };
  return c.json(response, 201);
});

taskRoutes.patch('/tasks/:id', async (c) => {
  const taskId = c.req.param('id');
  if (!uuidSchema.safeParse(taskId).success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'task_id yaroqli UUID bo‘lishi kerak.');
  }

  const json = await parseJsonBody(c);
  if (!json.ok) return json.response;

  const parsed = updateTaskSchema.safeParse(json.data);
  if (!parsed.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Vazifa yangilash qiymati noto‘g‘ri.', zodDetails(parsed.error));
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const updated = await createTaskRepository(db).updateForUser(
    user.id,
    taskId,
    parsed.data as D1Row,
    new Date().toISOString(),
  );

  if (!updated) {
    return apiError(c, 404, 'NOT_FOUND', 'Vazifa topilmadi.');
  }

  const response: ApiSuccessResponse<{ task: Task }> = {
    ok: true,
    data: { task: toPublicTask(updated) },
  };
  return c.json(response, 200);
});

taskRoutes.delete('/tasks/:id', async (c) => {
  const taskId = c.req.param('id');
  if (!uuidSchema.safeParse(taskId).success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'task_id yaroqli UUID bo‘lishi kerak.');
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const archived = await createTaskRepository(db).archiveForUser(
    user.id,
    taskId,
    new Date().toISOString(),
  );

  if (!archived) {
    return apiError(c, 404, 'NOT_FOUND', 'Vazifa topilmadi.');
  }

  return c.json(
    {
      ok: true,
      data: {
        id: String(archived.id),
        status: 'archived',
        deleted_at: String(archived.deleted_at),
      },
    },
    200,
  );
});
