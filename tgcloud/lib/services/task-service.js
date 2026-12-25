import { getIsoWeekday, getLocalDate, getWeekBounds } from '../domain/timezone.js';
import { assertCoreValid as assertValid, createCoreNotFoundError as createNotFoundError } from '../errors-core.js';
import {
  fromScaledInt,
  toScaledInt,
  validateCreateTask,
  validateResolvedUpdateTask,
  validateTodayTasksQuery,
  validateUuid,
} from '../validation.js';
import { toPublicCheckIn, toPublicTask } from './goal-service.js';

export function createTaskService({ repos, clock, idGenerator }) {
  return {
    async createTask(user, input) {
      const data = assertValid(validateCreateTask(input));
      const now = clock.nowUtcIso();

      const created = await repos.tasks.createAtomicForUser({
        id: idGenerator.nextUuid(),
        user_id: user.id,
        goal_id: data.goal_id,
        milestone_id: data.milestone_id,
        title: data.title,
        recurrence_type: data.recurrence_type,
        scheduled_weekdays: data.scheduled_weekdays,
        weekly_target_count: data.weekly_target_count,
        due_date: data.due_date,
        target_amount_x100: data.target_amount != null ? toScaledInt(data.target_amount) : null,
        unit: data.unit,
        progress_mode: data.progress_mode,
        status: 'active',
        sort_order: data.sort_order,
        created_at: now,
        updated_at: now,
      });

      if (!created) {
        throw createNotFoundError('Maqsad yoki bosqich topilmadi', 'goal');
      }

      return { task: toPublicTask(created) };
    },

    async updateTask(user, taskId, input) {
      assertValid(validateUuid(taskId, 'task_id'));
      const existing = await repos.tasks.findByIdForUser(user.id, taskId);
      if (!existing) throw createNotFoundError('Vazifa topilmadi', 'task');

      const { patch } = assertValid(validateResolvedUpdateTask(input, existing));
      const repoPatch = {};
      if (patch.milestone_id !== undefined) repoPatch.milestone_id = patch.milestone_id;
      if (patch.title !== undefined) repoPatch.title = patch.title;
      if (patch.scheduled_weekdays !== undefined) repoPatch.scheduled_weekdays = patch.scheduled_weekdays;
      if (patch.weekly_target_count !== undefined) {
        repoPatch.weekly_target_count = patch.weekly_target_count;
      }
      if (patch.due_date !== undefined) repoPatch.due_date = patch.due_date;
      if (patch.target_amount !== undefined) {
        repoPatch.target_amount_x100 =
          patch.target_amount !== null ? toScaledInt(patch.target_amount) : null;
      }
      if (patch.unit !== undefined) repoPatch.unit = patch.unit;
      if (patch.status !== undefined) repoPatch.status = patch.status;
      if (patch.sort_order !== undefined) repoPatch.sort_order = patch.sort_order;

      const updated = await repos.tasks.updateForUser(user.id, taskId, repoPatch, clock.nowUtcIso());
      if (!updated) throw createNotFoundError('Vazifa yoki bosqich topilmadi', 'task');

      return { task: toPublicTask(updated) };
    },

    async archiveTask(user, taskId) {
      assertValid(validateUuid(taskId, 'task_id'));
      const archived = await repos.tasks.archiveForUser(user.id, taskId, clock.nowUtcIso());
      if (!archived) throw createNotFoundError('Vazifa topilmadi', 'task');
      return { id: archived.id, status: 'archived', deleted_at: archived.deleted_at };
    },

    async getTodayTasks(user, queryInput = {}) {
      const query = assertValid(validateTodayTasksQuery(queryInput));
      const targetDate = query.date ?? getLocalDate(clock.now(), user.timezone);
      const weekday = getIsoWeekday(targetDate);
      const { startDate: weekStart, endDate: weekEnd } = getWeekBounds(targetDate);

      const [activeTasks, weekCheckIns] = await Promise.all([
        repos.tasks.listActiveWithGoalForUser(user.id, { goalId: query.goal_id }),
        repos.checkIns.listActiveByUserDateRange(user.id, weekStart, weekEnd),
      ]);

      const todayCheckInsByTask = new Map();
      const weekCompletedDaysByTask = new Map();

      for (const ci of weekCheckIns) {
        if (!ci.task_id) continue;
        if (ci.occurred_on === targetDate) {
          if (!todayCheckInsByTask.has(ci.task_id)) todayCheckInsByTask.set(ci.task_id, []);
          todayCheckInsByTask.get(ci.task_id).push(ci);
        }
        if (ci.status === 'done' || ci.status === 'partial') {
          if (!weekCompletedDaysByTask.has(ci.task_id)) {
            weekCompletedDaysByTask.set(ci.task_id, new Set());
          }
          weekCompletedDaysByTask.get(ci.task_id).add(ci.occurred_on);
        }
      }

      const items = [];
      let completedCount = 0;

      for (const task of activeTasks) {
        const todayList = todayCheckInsByTask.get(task.id) ?? [];
        const hasTodayAction = todayList.some((c) => c.status === 'done' || c.status === 'partial');
        const weekDoneCount = weekCompletedDaysByTask.get(task.id)?.size ?? 0;

        let dueToday = false;
        if (task.recurrence_type === 'daily') {
          dueToday = true;
        } else if (task.recurrence_type === 'weekly') {
          if (Array.isArray(task.scheduled_weekdays) && task.scheduled_weekdays.length > 0) {
            dueToday = task.scheduled_weekdays.includes(weekday) || todayList.length > 0;
          } else if (task.weekly_target_count != null) {
            dueToday = weekDoneCount < task.weekly_target_count || todayList.length > 0;
          }
        } else if (task.recurrence_type === 'once') {
          dueToday = task.due_date === null || task.due_date <= targetDate;
        }

        if (!dueToday) continue;

        const totalDeltaX100 = todayList
          .filter((c) => c.status === 'done' || c.status === 'partial')
          .reduce((sum, c) => sum + Number(c.value_delta_x100 ?? 0), 0);

        const isCompleted =
          hasTodayAction &&
          (task.progress_mode !== 'cumulative' ||
            task.target_amount_x100 === null ||
            totalDeltaX100 >= task.target_amount_x100);

        if (isCompleted) completedCount += 1;

        items.push({
          id: task.id,
          goal_id: task.goal_id,
          goal_title: task.goal_title,
          title: task.title,
          recurrence_type: task.recurrence_type,
          progress_mode: task.progress_mode,
          target_amount: task.target_amount,
          unit: task.unit,
          due_date: task.due_date,
          is_overdue:
            task.recurrence_type === 'once' &&
            task.due_date !== null &&
            task.due_date < targetDate &&
            !isCompleted,
          today_check_ins: todayList.map(toPublicCheckIn),
          today_total_delta: fromScaledInt(totalDeltaX100),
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
    },
  };
}
