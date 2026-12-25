import { ERROR_CODES, WEIGHT_LIMITS } from '../constants.js';
import { computeGoalMetrics } from '../domain/progress.js';
import { getLocalDate } from '../domain/timezone.js';
import {
  assertValid,
  createConflictError,
  createInvalidStateError,
  createNotFoundError,
  createValidationError,
} from '../errors-core.js';
import {
  toScaledInt,
  validateCheckInForMode,
  validateCreateCheckInRequest,
  validateResolvedUpdateCheckIn,
  validateUuid,
} from '../validation.js';
import { toPublicCheckIn } from './goal-service.js';

function isSameIdempotentPayload(existing, candidate) {
  return (
    existing.goal_id === candidate.goal_id &&
    (existing.task_id ?? null) === (candidate.task_id ?? null) &&
    existing.entry_type === candidate.entry_type &&
    existing.occurred_on === candidate.occurred_on &&
    existing.status === candidate.status &&
    (existing.value_delta_x100 ?? null) === (candidate.value_delta_x100 ?? null) &&
    (existing.recorded_value_x100 ?? null) === (candidate.recorded_value_x100 ?? null)
  );
}

function buildGoalProgressSnapshot(goal, asOfDate) {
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

export function createCheckInService({ repos, clock, idGenerator }) {
  return {
    /**
     * Check-in yaratadi:
     * - `entry_type` clientdan qabul qilinmaydi, faqat serverdagi goal/task dan aniqlanadi;
     * - `insertAtomicForUser` ownership + active + `(user_id, idempotency_key)` ni bitta SQLda tekshiradi;
     * - `recomputeCurrentValueAtomic` progressni `check_ins` manbasidan bitta SQLda qayta hisoblaydi.
     */
    async createCheckIn(user, goalId, input) {
      assertValid(validateUuid(goalId, 'goal_id'));
      const baseData = assertValid(validateCreateCheckInRequest(input));

      const goal = await repos.goals.findByIdForUser(user.id, goalId);
      if (!goal) {
        throw createNotFoundError('Maqsad topilmadi', 'goal');
      }

      let task = null;
      if (baseData.task_id !== null) {
        task = await repos.tasks.findByIdForUser(user.id, baseData.task_id);
        if (!task || task.goal_id !== goal.id) {
          throw createNotFoundError('Vazifa topilmadi', 'task');
        }
      }

      const serverEntryType = task ? task.progress_mode : goal.metric_mode;
      const resolved = assertValid(validateCheckInForMode(input, serverEntryType));

      if (
        goal.goal_type === 'weight' &&
        serverEntryType === 'measurement' &&
        resolved.status === 'done' &&
        resolved.recorded_value !== null
      ) {
        const unitKey = String(goal.unit || '').toLowerCase();
        const limits = WEIGHT_LIMITS[unitKey];
        if (limits && (resolved.recorded_value < limits.min || resolved.recorded_value > limits.max)) {
          throw createValidationError('Vazn qiymati ruxsat etilgan oraliqdan tashqarida', [
            {
              field: 'recorded_value',
              message: `weight recorded_value ${limits.min}–${limits.max} ${unitKey} oralig‘ida bo‘lishi kerak`,
            },
          ]);
        }
      }

      const now = clock.nowUtcIso();
      const candidate = {
        id: idGenerator.nextUuid(),
        user_id: user.id,
        goal_id: goal.id,
        task_id: task ? task.id : null,
        task_title_snapshot: task ? task.title : null,
        entry_type: serverEntryType,
        occurred_on: resolved.occurred_on,
        status: resolved.status,
        value_delta_x100: resolved.value_delta !== null ? toScaledInt(resolved.value_delta) : null,
        recorded_value_x100:
          resolved.recorded_value !== null ? toScaledInt(resolved.recorded_value) : null,
        note: resolved.note,
        idempotency_key: resolved.idempotency_key,
        created_at: now,
        updated_at: now,
      };

      const insertRes = await repos.checkIns.insertAtomicForUser(candidate);
      const asOfDate = getLocalDate(clock.now(), user.timezone);

      if (!insertRes.inserted) {
        const existing = await repos.checkIns.findByIdempotencyKey(
          user.id,
          resolved.idempotency_key,
        );
        if (!existing) {
          throw createNotFoundError('Maqsad yoki vazifa arxivlangan yoki topilmadi', 'goal');
        }
        if (!isSameIdempotentPayload(existing, candidate)) {
          throw createConflictError(
            'Ushbu idempotency_key boshqa check-in ma‘lumotlari bilan ishlatilgan',
            ERROR_CODES.IDEMPOTENCY_KEY_CONFLICT,
          );
        }

        // Idempotent replay ham crash-after-insert driftini tuzatadi
        const syncedGoal =
          (await repos.goals.recomputeCurrentValueAtomic(user.id, goal.id, { now })) ?? goal;
        return {
          check_in: toPublicCheckIn(existing),
          goal_progress: buildGoalProgressSnapshot(syncedGoal, asOfDate),
          idempotent_replay: true,
        };
      }

      const updatedGoal = await repos.goals.recomputeCurrentValueAtomic(user.id, goal.id, { now });
      if (!updatedGoal) {
        throw createNotFoundError('Maqsad topilmadi', 'goal');
      }

      return {
        check_in: toPublicCheckIn(insertRes.row),
        goal_progress: buildGoalProgressSnapshot(updatedGoal, asOfDate),
        idempotent_replay: false,
      };
    },

    async updateCheckIn(user, checkInId, input) {
      assertValid(validateUuid(checkInId, 'check_in_id'));
      const existing = await repos.checkIns.findByIdForUser(user.id, checkInId);
      if (!existing) throw createNotFoundError('Check-in topilmadi', 'check_in');
      if (existing.voided_at !== null) {
        throw createInvalidStateError('Bekor qilingan check-inni tahrirlab bo‘lmaydi');
      }

      const goal = await repos.goals.findByIdForUser(user.id, existing.goal_id);
      if (!goal) throw createNotFoundError('Maqsad topilmadi', 'goal');

      const { resolved } = assertValid(validateResolvedUpdateCheckIn(input, existing, goal));
      const now = clock.nowUtcIso();

      const updated = await repos.checkIns.updateForUser(
        user.id,
        checkInId,
        {
          status: resolved.status,
          value_delta_x100: resolved.value_delta !== null ? toScaledInt(resolved.value_delta) : null,
          recorded_value_x100:
            resolved.recorded_value !== null ? toScaledInt(resolved.recorded_value) : null,
          occurred_on: resolved.occurred_on,
          note: resolved.note,
        },
        now,
      );
      if (!updated) throw createNotFoundError('Check-in topilmadi', 'check_in');

      const updatedGoal = await repos.goals.recomputeCurrentValueAtomic(user.id, goal.id, { now });
      const asOfDate = getLocalDate(clock.now(), user.timezone);

      return {
        check_in: toPublicCheckIn(updated),
        goal_progress: buildGoalProgressSnapshot(updatedGoal ?? goal, asOfDate),
        idempotent_replay: false,
      };
    },

    async voidCheckIn(user, checkInId) {
      assertValid(validateUuid(checkInId, 'check_in_id'));
      const existing = await repos.checkIns.findByIdForUser(user.id, checkInId);
      if (!existing) throw createNotFoundError('Check-in topilmadi', 'check_in');

      const goal = await repos.goals.findByIdForUser(user.id, existing.goal_id);
      if (!goal) throw createNotFoundError('Maqsad topilmadi', 'goal');

      const now = clock.nowUtcIso();
      let voidedAt = existing.voided_at;

      if (voidedAt === null) {
        const voided = await repos.checkIns.voidForUser(user.id, checkInId, now);
        if (!voided) throw createNotFoundError('Check-in topilmadi', 'check_in');
        voidedAt = voided.voided_at;
      }

      const updatedGoal = await repos.goals.recomputeCurrentValueAtomic(user.id, goal.id, { now });
      const asOfDate = getLocalDate(clock.now(), user.timezone);

      return {
        id: existing.id,
        voided_at: voidedAt,
        goal_progress: buildGoalProgressSnapshot(updatedGoal ?? goal, asOfDate),
      };
    },
  };
}
