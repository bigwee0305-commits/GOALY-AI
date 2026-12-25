import { createPlanningEngineRegistry } from '../domain/planner.js';
import { computeGoalMetrics, deriveCurrentValueX100 } from '../domain/progress.js';
import { getLocalDate } from '../domain/timezone.js';
import {
  assertValid,
  createConflictError,
  createNotFoundError,
} from '../errors-core.js';
import {
  toScaledInt,
  validateCreateGoal,
  validateCreateMilestone,
  validateListGoalsQuery,
  validateResolvedUpdateGoal,
  validateUpdateMilestone,
  validateUuid,
} from '../validation.js';

export function toPublicGoal(goal) {
  if (!goal) return null;
  return {
    id: goal.id,
    user_id: goal.user_id,
    title: goal.title,
    description: goal.description,
    goal_type: goal.goal_type,
    metric_mode: goal.metric_mode,
    metric_direction: goal.metric_direction,
    status: goal.status,
    priority: goal.priority,
    unit: goal.unit,
    start_value: goal.start_value,
    target_value: goal.target_value,
    current_value: goal.current_value,
    start_date: goal.start_date,
    deadline_date: goal.deadline_date,
    planning_mode: goal.planning_mode,
    planning_config: goal.planning_config,
    completed_at: goal.completed_at,
    deleted_at: goal.deleted_at,
    created_at: goal.created_at,
    updated_at: goal.updated_at,
  };
}

export function toPublicMilestone(m) {
  if (!m) return null;
  return {
    id: m.id,
    user_id: m.user_id,
    goal_id: m.goal_id,
    title: m.title,
    sort_order: m.sort_order,
    target_value: m.target_value,
    target_date: m.target_date,
    status: m.status,
    completed_at: m.completed_at,
    created_at: m.created_at,
    updated_at: m.updated_at,
  };
}

export function toPublicTask(t) {
  if (!t) return null;
  return {
    id: t.id,
    user_id: t.user_id,
    goal_id: t.goal_id,
    milestone_id: t.milestone_id,
    title: t.title,
    recurrence_type: t.recurrence_type,
    scheduled_weekdays: t.scheduled_weekdays,
    weekly_target_count: t.weekly_target_count,
    due_date: t.due_date,
    target_amount: t.target_amount,
    unit: t.unit,
    progress_mode: t.progress_mode,
    status: t.status,
    sort_order: t.sort_order,
    deleted_at: t.deleted_at,
    created_at: t.created_at,
    updated_at: t.updated_at,
  };
}

export function toPublicCheckIn(c) {
  if (!c) return null;
  return {
    id: c.id,
    user_id: c.user_id,
    goal_id: c.goal_id,
    task_id: c.task_id,
    task_title_snapshot: c.task_title_snapshot,
    entry_type: c.entry_type,
    occurred_on: c.occurred_on,
    status: c.status,
    value_delta: c.value_delta,
    recorded_value: c.recorded_value,
    note: c.note,
    idempotency_key: c.idempotency_key,
    voided_at: c.voided_at,
    created_at: c.created_at,
    updated_at: c.updated_at,
  };
}

export function createGoalService({
  repos,
  clock,
  idGenerator,
  planningRegistry = createPlanningEngineRegistry(),
}) {
  return {
    async createGoal(user, input) {
      const data = assertValid(validateCreateGoal(input));
      const engine = planningRegistry.resolve(data.planning_mode);
      const plan = data.auto_plan
        ? engine.generatePlan(data)
        : { milestones: [], tasks: [], notices: [] };

      const now = clock.nowUtcIso();
      const goalId = idGenerator.nextUuid();
      const startValueX100 = toScaledInt(data.start_value);
      const targetValueX100 = toScaledInt(data.target_value);

      const goal = await repos.goals.create({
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
        start_value_x100: startValueX100,
        target_value_x100: targetValueX100,
        current_value_x100: startValueX100,
        start_date: data.start_date,
        deadline_date: data.deadline_date,
        planning_mode: data.planning_mode,
        planning_config: data.planning_config ?? {},
        metadata: {},
        created_at: now,
        updated_at: now,
      });

      try {
        const milestoneRows = plan.milestones.map((m, idx) => ({
          id: idGenerator.nextUuid(),
          user_id: user.id,
          goal_id: goalId,
          title: m.title,
          sort_order: m.sort_order ?? idx,
          target_value_x100: m.target_value != null ? toScaledInt(m.target_value) : null,
          target_date: m.target_date ?? null,
          status: 'pending',
          created_at: now,
          updated_at: now,
        }));

        const taskRows = plan.tasks.map((t, idx) => ({
          id: idGenerator.nextUuid(),
          user_id: user.id,
          goal_id: goalId,
          milestone_id: null,
          title: t.title,
          recurrence_type: t.recurrence_type,
          scheduled_weekdays: t.scheduled_weekdays ?? null,
          weekly_target_count: t.weekly_target_count ?? null,
          due_date: t.due_date ?? null,
          target_amount_x100: t.target_amount != null ? toScaledInt(t.target_amount) : null,
          unit: t.unit ?? null,
          progress_mode: t.progress_mode,
          status: 'active',
          sort_order: t.sort_order ?? idx,
          created_at: now,
          updated_at: now,
        }));

        const createdMilestones = await repos.milestones.createBatch(milestoneRows);
        const createdTasks = await repos.tasks.createBatch(taskRows);

        return {
          goal: toPublicGoal(goal),
          milestones: createdMilestones.map(toPublicMilestone),
          tasks: createdTasks.map(toPublicTask),
          notices: plan.notices,
        };
      } catch (err) {
        // db.transaction() yo'qligi sababli qisman reja yozuvini tozalaymiz
        await repos.goals.hardDeleteForCleanup(user.id, goalId);
        throw err;
      }
    },

    async listGoals(user, queryInput = {}) {
      const query = assertValid(validateListGoalsQuery(queryInput));
      const asOfDate = getLocalDate(clock.now(), user.timezone);
      const [{ items, next_cursor }, activeTaskCounts] = await Promise.all([
        repos.goals.listForUser(user.id, query),
        repos.tasks.countActiveByGoalForUser(user.id),
      ]);

      return {
        items: items.map((goal) => {
          const metrics = computeGoalMetrics({ goal, asOfDate });
          return {
            ...toPublicGoal(goal),
            progress_percent: metrics.progress_percent,
            pace_status: metrics.pace_status,
            days_remaining: metrics.days_remaining,
            active_task_count: activeTaskCounts.get(goal.id) ?? 0,
          };
        }),
        next_cursor,
      };
    },

    async getGoalDetail(user, goalId) {
      assertValid(validateUuid(goalId, 'goal_id'));
      let goal = await repos.goals.findByIdForUser(user.id, goalId);
      if (!goal) throw createNotFoundError('Maqsad topilmadi', 'goal');

      const [milestones, tasks, activeCheckIns] = await Promise.all([
        repos.milestones.listByGoalForUser(user.id, goalId),
        repos.tasks.listByGoalForUser(user.id, goalId),
        repos.checkIns.listAllActiveByGoalForUser(user.id, goalId),
      ]);

      // Crash-after-insert drift recovery: agar cached current_value_x100 eskirgan bo'lsa
      // Source of Truth (`check_ins`) dan bitta atomar SQL bilan tiklanadi.
      const liveValueX100 = deriveCurrentValueX100(goal, activeCheckIns);
      if (liveValueX100 !== goal.current_value_x100) {
        const healed = await repos.goals.recomputeCurrentValueAtomic(user.id, goalId, {
          now: clock.nowUtcIso(),
        });
        if (healed) goal = healed;
      }

      const asOfDate = getLocalDate(clock.now(), user.timezone);
      const metrics = computeGoalMetrics({ goal, checkIns: activeCheckIns, asOfDate });

      return {
        goal: toPublicGoal(goal),
        milestones: milestones.map(toPublicMilestone),
        tasks: tasks.map(toPublicTask),
        recent_check_ins: activeCheckIns.slice(0, 50).map(toPublicCheckIn),
        metrics: {
          progress_percent: metrics.progress_percent,
          pace_status: metrics.pace_status,
          days_remaining: metrics.days_remaining,
          required_daily_rate: metrics.required_daily_rate,
          current_daily_rate: metrics.current_daily_rate,
          streak_days: metrics.streak_days,
          ...(metrics.in_target_band !== undefined ? { in_target_band: metrics.in_target_band } : {}),
        },
      };
    },

    async updateGoal(user, goalId, input) {
      assertValid(validateUuid(goalId, 'goal_id'));
      const existing = await repos.goals.findByIdForUser(user.id, goalId);
      if (!existing) throw createNotFoundError('Maqsad topilmadi', 'goal');

      const { patch } = assertValid(validateResolvedUpdateGoal(input, existing));
      const now = clock.nowUtcIso();

      const repoPatch = {};
      if (patch.title !== undefined) repoPatch.title = patch.title;
      if (patch.description !== undefined) repoPatch.description = patch.description;
      if (patch.priority !== undefined) repoPatch.priority = patch.priority;
      if (patch.status !== undefined) {
        repoPatch.status = patch.status;
        repoPatch.completed_at = patch.status === 'completed' ? now : null;
      }
      if (patch.target_value !== undefined) {
        repoPatch.target_value_x100 = toScaledInt(patch.target_value);
      }
      if (patch.deadline_date !== undefined) repoPatch.deadline_date = patch.deadline_date;
      if (patch.planning_config !== undefined) repoPatch.planning_config = patch.planning_config;

      const updated = await repos.goals.updateForUser(user.id, goalId, repoPatch, {
        expectedVersion: existing.version,
        now,
      });
      if (!updated) {
        throw createConflictError('Maqsad parallel tarzda o‘zgartirilgan, qayta urinib ko‘ring');
      }

      let recalculated = false;
      if (patch.recalculate_plan === true) {
        const engine = planningRegistry.resolve(updated.planning_mode);
        const plan = engine.generatePlan({
          ...updated,
          planning_config: updated.planning_config,
        });
        await repos.milestones.deletePendingByGoalForUser(user.id, goalId, now);
        const newMilestones = plan.milestones.map((m, idx) => ({
          id: idGenerator.nextUuid(),
          user_id: user.id,
          goal_id: goalId,
          title: m.title,
          sort_order: m.sort_order ?? idx,
          target_value_x100: m.target_value != null ? toScaledInt(m.target_value) : null,
          target_date: m.target_date ?? null,
          status: 'pending',
          created_at: now,
          updated_at: now,
        }));
        await repos.milestones.createBatch(newMilestones);
        recalculated = true;
      }

      return { goal: toPublicGoal(updated), recalculated };
    },

    async archiveGoal(user, goalId) {
      assertValid(validateUuid(goalId, 'goal_id'));
      const now = clock.nowUtcIso();

      // Parent-first soft-delete: avval `goals`, so'ng child `tasks` arxivlanadi; `check_ins` saqlanadi.
      const archived = await repos.goals.archiveForUser(user.id, goalId, now);
      if (!archived) throw createNotFoundError('Maqsad topilmadi', 'goal');

      await repos.tasks.archiveByGoalForUser(user.id, goalId, now);

      return {
        id: archived.id,
        status: 'archived',
        deleted_at: archived.deleted_at,
      };
    },

    async createMilestone(user, input) {
      const data = assertValid(validateCreateMilestone(input));
      const now = clock.nowUtcIso();
      const created = await repos.milestones.createAtomicForUser({
        id: idGenerator.nextUuid(),
        user_id: user.id,
        goal_id: data.goal_id,
        title: data.title,
        sort_order: data.sort_order,
        target_value_x100: data.target_value != null ? toScaledInt(data.target_value) : null,
        target_date: data.target_date,
        status: 'pending',
        created_at: now,
        updated_at: now,
      });
      if (!created) throw createNotFoundError('Maqsad topilmadi', 'goal');
      return { milestone: toPublicMilestone(created) };
    },

    async updateMilestone(user, milestoneId, input) {
      assertValid(validateUuid(milestoneId, 'milestone_id'));
      const patch = assertValid(validateUpdateMilestone(input));
      const now = clock.nowUtcIso();

      const repoPatch = {};
      if (patch.title !== undefined) repoPatch.title = patch.title;
      if (patch.sort_order !== undefined) repoPatch.sort_order = patch.sort_order;
      if (patch.target_value !== undefined) {
        repoPatch.target_value_x100 =
          patch.target_value !== null ? toScaledInt(patch.target_value) : null;
      }
      if (patch.target_date !== undefined) repoPatch.target_date = patch.target_date;
      if (patch.status !== undefined) {
        repoPatch.status = patch.status;
        repoPatch.completed_at = patch.status === 'completed' ? now : null;
      }

      const updated = await repos.milestones.updateForUser(user.id, milestoneId, repoPatch, now);
      if (!updated) throw createNotFoundError('Bosqich topilmadi', 'milestone');
      return { milestone: toPublicMilestone(updated) };
    },

    async deleteMilestone(user, milestoneId) {
      assertValid(validateUuid(milestoneId, 'milestone_id'));
      const deleted = await repos.milestones.deleteForUser(user.id, milestoneId, clock.nowUtcIso());
      if (!deleted) throw createNotFoundError('Bosqich topilmadi', 'milestone');
      return { id: deleted.id, deleted: true };
    },
  };
}
