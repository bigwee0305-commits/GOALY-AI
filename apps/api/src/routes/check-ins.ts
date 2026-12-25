import {
  createCheckInRequestSchema,
  createModeScopedCheckInSchema,
  updateCheckInRequestSchema,
  uuidSchema,
  WEIGHT_LIMITS,
  type ApiSuccessResponse,
  type CheckIn,
  type CheckInMutationResponse,
  type Goal,
  type GoalProgressSnapshot,
  type VoidCheckInResponse,
} from '@goaly/shared';
import { Hono } from 'hono';
import { requireAuth } from '../auth/middleware.js';
import { getD1Database } from '../db/d1.js';
import {
  createCheckInRepository,
  createGoalRepository,
  createTaskRepository,
} from '../db/repositories.js';
import { computeGoalMetrics, toPublicCheckIn, toPublicGoal, toPublicTask } from '../domain/progress.js';
import { getLocalDate } from '../domain/timezone.js';
import type { AppEnv } from '../env.js';
import { apiError, parseJsonBody, zodDetails } from './http-helpers.js';

export const checkInRoutes = new Hono<AppEnv>();

checkInRoutes.use('/goals/:id/check-ins', requireAuth);
checkInRoutes.use('/check-ins/*', requireAuth);

function buildGoalProgressSnapshot(goal: Goal, asOfDate: string): GoalProgressSnapshot {
  const metrics = computeGoalMetrics({ goal, asOfDate });
  return {
    goal_id: goal.id,
    current_value: metrics.current_value,
    target_value: metrics.target_value,
    progress_percent: metrics.progress_percent,
    pace_status: metrics.pace_status,
    goal_completed: metrics.goal_completed,
  };
}

function isSameIdempotentPayload(existing: CheckIn, candidate: {
  goal_id: string;
  task_id: string | null;
  entry_type: CheckIn['entry_type'];
  occurred_on: string;
  status: CheckIn['status'];
  value_delta: number | null;
  recorded_value: number | null;
}): boolean {
  return (
    existing.goal_id === candidate.goal_id &&
    existing.task_id === candidate.task_id &&
    existing.entry_type === candidate.entry_type &&
    existing.occurred_on === candidate.occurred_on &&
    existing.status === candidate.status &&
    existing.value_delta === candidate.value_delta &&
    existing.recorded_value === candidate.recorded_value
  );
}

checkInRoutes.post('/goals/:id/check-ins', async (c) => {
  const goalId = c.req.param('id');
  if (!uuidSchema.safeParse(goalId).success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'goal_id yaroqli UUID bo‘lishi kerak.');
  }

  const json = await parseJsonBody(c);
  if (!json.ok) return json.response;

  const baseParsed = createCheckInRequestSchema.safeParse(json.data);
  if (!baseParsed.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Check-in ma’lumotlari noto‘g‘ri.', zodDetails(baseParsed.error));
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const goalRepo = createGoalRepository(db);
  const taskRepo = createTaskRepository(db);
  const checkInRepo = createCheckInRepository(db);

  const goalRow = await goalRepo.findByIdForUser(user.id, goalId);
  if (!goalRow) {
    return apiError(c, 404, 'NOT_FOUND', 'Maqsad topilmadi.');
  }
  const goal = toPublicGoal(goalRow);

  let task = null;
  if (baseParsed.data.task_id !== null) {
    const taskRow = await taskRepo.findByIdForUser(user.id, baseParsed.data.task_id);
    if (!taskRow || String(taskRow.goal_id) !== goal.id) {
      return apiError(c, 404, 'NOT_FOUND', 'Vazifa topilmadi.');
    }
    task = toPublicTask(taskRow);
  }

  const serverEntryType = task ? task.progress_mode : goal.metric_mode;
  const scopedParsed = createModeScopedCheckInSchema(serverEntryType).safeParse(json.data);
  if (!scopedParsed.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Check-in qiymati maqsad rejimiga mos emas.', zodDetails(scopedParsed.error));
  }
  const resolved = scopedParsed.data;

  if (
    goal.goal_type === 'weight' &&
    serverEntryType === 'measurement' &&
    resolved.status === 'done' &&
    resolved.recorded_value !== null
  ) {
    const unitKey = goal.unit.toLowerCase() as keyof typeof WEIGHT_LIMITS;
    const limits = WEIGHT_LIMITS[unitKey];
    if (limits && (resolved.recorded_value < limits.min || resolved.recorded_value > limits.max)) {
      return apiError(c, 400, 'VALIDATION_ERROR', 'Vazn qiymati ruxsat etilgan oraliqdan tashqarida.', [
        {
          field: 'recorded_value',
          message: `weight recorded_value ${limits.min}–${limits.max} ${unitKey} oralig‘ida bo‘lishi kerak`,
        },
      ]);
    }
  }

  const now = new Date().toISOString();
  const asOfDate = getLocalDate(new Date(), user.timezone);
  const insertRes = await checkInRepo.insertAtomicForUser({
    id: crypto.randomUUID(),
    user_id: user.id,
    goal_id: goal.id,
    task_id: task ? task.id : null,
    task_title_snapshot: task ? task.title : null,
    entry_type: serverEntryType,
    occurred_on: resolved.occurred_on,
    status: resolved.status,
    value_delta: resolved.value_delta,
    recorded_value: resolved.recorded_value,
    note: resolved.note,
    idempotency_key: resolved.idempotency_key,
    created_at: now,
    updated_at: now,
  });

  if (!insertRes.inserted) {
    const existingRow = await checkInRepo.findByIdempotencyKey(user.id, resolved.idempotency_key);
    if (!existingRow) {
      return apiError(c, 404, 'NOT_FOUND', 'Maqsad yoki vazifa arxivlangan yoki topilmadi.');
    }
    const existing = toPublicCheckIn(existingRow);
    if (
      !isSameIdempotentPayload(existing, {
        goal_id: goal.id,
        task_id: task ? task.id : null,
        entry_type: serverEntryType,
        occurred_on: resolved.occurred_on,
        status: resolved.status,
        value_delta: resolved.value_delta,
        recorded_value: resolved.recorded_value,
      })
    ) {
      return apiError(
        c,
        409,
        'IDEMPOTENCY_KEY_CONFLICT',
        'Ushbu idempotency_key boshqa check-in ma‘lumotlari bilan ishlatilgan.',
      );
    }

    const syncedRow = await goalRepo.recomputeCurrentValueAtomic(user.id, goal.id, { now });
    const syncedGoal = syncedRow ? toPublicGoal(syncedRow) : goal;
    const replay: ApiSuccessResponse<CheckInMutationResponse> = {
      ok: true,
      data: {
        check_in: existing,
        goal_progress: buildGoalProgressSnapshot(syncedGoal, asOfDate),
        idempotent_replay: true,
      },
    };
    return c.json(replay, 200);
  }

  const updatedGoalRow = await goalRepo.recomputeCurrentValueAtomic(user.id, goal.id, { now });
  if (!updatedGoalRow || !insertRes.row) {
    return apiError(c, 404, 'NOT_FOUND', 'Maqsad topilmadi.');
  }

  const response: ApiSuccessResponse<CheckInMutationResponse> = {
    ok: true,
    data: {
      check_in: toPublicCheckIn(insertRes.row),
      goal_progress: buildGoalProgressSnapshot(toPublicGoal(updatedGoalRow), asOfDate),
      idempotent_replay: false,
    },
  };
  return c.json(response, 201);
});

checkInRoutes.patch('/check-ins/:id', async (c) => {
  const checkInId = c.req.param('id');
  if (!uuidSchema.safeParse(checkInId).success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'check_in_id yaroqli UUID bo‘lishi kerak.');
  }

  const json = await parseJsonBody(c);
  if (!json.ok) return json.response;

  const parsed = updateCheckInRequestSchema.safeParse(json.data);
  if (!parsed.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Check-in yangilash qiymati noto‘g‘ri.', zodDetails(parsed.error));
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const checkInRepo = createCheckInRepository(db);
  const goalRepo = createGoalRepository(db);

  const existingRow = await checkInRepo.findByIdForUser(user.id, checkInId);
  if (!existingRow) {
    return apiError(c, 404, 'NOT_FOUND', 'Check-in topilmadi.');
  }
  const existing = toPublicCheckIn(existingRow);
  if (existing.voided_at !== null) {
    return apiError(c, 409, 'INVALID_STATE', 'Bekor qilingan check-inni tahrirlab bo‘lmaydi.');
  }

  const goalRow = await goalRepo.findByIdForUser(user.id, existing.goal_id);
  if (!goalRow) {
    return apiError(c, 404, 'NOT_FOUND', 'Maqsad topilmadi.');
  }

  const merged = {
    task_id: existing.task_id,
    status: parsed.data.status ?? existing.status,
    value_delta: parsed.data.value_delta !== undefined ? parsed.data.value_delta : existing.value_delta,
    recorded_value:
      parsed.data.recorded_value !== undefined ? parsed.data.recorded_value : existing.recorded_value,
    note: parsed.data.note !== undefined ? parsed.data.note : existing.note,
    occurred_on: parsed.data.occurred_on ?? existing.occurred_on,
    idempotency_key: existing.idempotency_key,
  };

  const validated = createModeScopedCheckInSchema(existing.entry_type).safeParse(merged);
  if (!validated.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Yangilangan check-in qiymati noto‘g‘ri.', zodDetails(validated.error));
  }

  const now = new Date().toISOString();
  const updatedRow = await checkInRepo.updateForUser(user.id, checkInId, validated.data, now);
  if (!updatedRow) {
    return apiError(c, 404, 'NOT_FOUND', 'Check-in topilmadi.');
  }

  const updatedGoalRow = await goalRepo.recomputeCurrentValueAtomic(user.id, existing.goal_id, { now });
  const asOfDate = getLocalDate(new Date(), user.timezone);
  const response: ApiSuccessResponse<CheckInMutationResponse> = {
    ok: true,
    data: {
      check_in: toPublicCheckIn(updatedRow),
      goal_progress: buildGoalProgressSnapshot(
        updatedGoalRow ? toPublicGoal(updatedGoalRow) : toPublicGoal(goalRow),
        asOfDate,
      ),
      idempotent_replay: false,
    },
  };
  return c.json(response, 200);
});

checkInRoutes.delete('/check-ins/:id', async (c) => {
  const checkInId = c.req.param('id');
  if (!uuidSchema.safeParse(checkInId).success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'check_in_id yaroqli UUID bo‘lishi kerak.');
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const checkInRepo = createCheckInRepository(db);
  const goalRepo = createGoalRepository(db);

  const existingRow = await checkInRepo.findByIdForUser(user.id, checkInId);
  if (!existingRow) {
    return apiError(c, 404, 'NOT_FOUND', 'Check-in topilmadi.');
  }
  const existing = toPublicCheckIn(existingRow);

  const goalRow = await goalRepo.findByIdForUser(user.id, existing.goal_id);
  if (!goalRow) {
    return apiError(c, 404, 'NOT_FOUND', 'Maqsad topilmadi.');
  }

  const now = new Date().toISOString();
  let voidedAt = existing.voided_at;
  if (voidedAt === null) {
    const voided = await checkInRepo.voidForUser(user.id, checkInId, now);
    if (!voided) return apiError(c, 404, 'NOT_FOUND', 'Check-in topilmadi.');
    voidedAt = String(voided.voided_at);
  }

  const updatedGoalRow = await goalRepo.recomputeCurrentValueAtomic(user.id, existing.goal_id, { now });
  const asOfDate = getLocalDate(new Date(), user.timezone);
  const response: ApiSuccessResponse<VoidCheckInResponse> = {
    ok: true,
    data: {
      id: existing.id,
      voided_at: voidedAt,
      goal_progress: buildGoalProgressSnapshot(
        updatedGoalRow ? toPublicGoal(updatedGoalRow) : toPublicGoal(goalRow),
        asOfDate,
      ),
    },
  };
  return c.json(response, 200);
});
