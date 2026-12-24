import { fromSqlJson, toSqlJson } from '../adapters/db.js';
import { fromScaledInt } from '../validation.js';

export function mapTaskRow(row) {
  if (!row) return null;
  const targetAmountX100 = row.target_amount_x100 != null ? Number(row.target_amount_x100) : null;
  return {
    id: row.id,
    user_id: row.user_id,
    goal_id: row.goal_id,
    milestone_id: row.milestone_id ?? null,
    title: row.title,
    recurrence_type: row.recurrence_type,
    scheduled_weekdays: fromSqlJson(row.scheduled_weekdays, null),
    weekly_target_count: row.weekly_target_count != null ? Number(row.weekly_target_count) : null,
    due_date: row.due_date ?? null,
    target_amount_x100: targetAmountX100,
    target_amount: targetAmountX100 !== null ? fromScaledInt(targetAmountX100) : null,
    unit: row.unit ?? null,
    progress_mode: row.progress_mode,
    status: row.status,
    sort_order: Number(row.sort_order),
    deleted_at: row.deleted_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function createTaskRepository(db) {
  return {
    /**
     * Parent goal ownership + non-archived va optional milestone (same user + same goal)
     * tekshiruvini bitta atomar SQL statementda bajaradi.
     */
    async createAtomicForUser(row) {
      const res = await db.run(
        `INSERT INTO tasks (
           id, user_id, goal_id, milestone_id, title, recurrence_type,
           scheduled_weekdays, weekly_target_count, due_date, target_amount_x100,
           unit, progress_mode, status, sort_order, deleted_at, created_at, updated_at
         )
         SELECT
           :id, g.user_id, g.id, :milestone_id, :title, :recurrence_type,
           :scheduled_weekdays, :weekly_target_count, :due_date, :target_amount_x100,
           :unit, :progress_mode, :status, :sort_order, NULL, :created_at, :updated_at
         FROM goals g
         WHERE g.id = :goal_id
           AND g.user_id = :user_id
           AND g.deleted_at IS NULL
           AND (
             :milestone_id IS NULL OR EXISTS (
               SELECT 1 FROM milestones m
               WHERE m.id = :milestone_id
                 AND m.user_id = :user_id
                 AND m.goal_id = g.id
             )
           )
         RETURNING *`,
        {
          ':id': row.id,
          ':user_id': row.user_id,
          ':goal_id': row.goal_id,
          ':milestone_id': row.milestone_id ?? null,
          ':title': row.title,
          ':recurrence_type': row.recurrence_type,
          ':scheduled_weekdays': toSqlJson(row.scheduled_weekdays ?? null),
          ':weekly_target_count': row.weekly_target_count ?? null,
          ':due_date': row.due_date ?? null,
          ':target_amount_x100': row.target_amount_x100 ?? null,
          ':unit': row.unit ?? null,
          ':progress_mode': row.progress_mode,
          ':status': row.status ?? 'active',
          ':sort_order': row.sort_order ?? 0,
          ':created_at': row.created_at,
          ':updated_at': row.updated_at,
        },
      );
      return mapTaskRow(res.rows[0] ?? null);
    },

    async createBatch(rows) {
      if (!rows.length) return [];
      const placeholders = [];
      const params = {};
      rows.forEach((row, i) => {
        placeholders.push(
          `(:id_${i}, :user_id_${i}, :goal_id_${i}, :milestone_id_${i}, :title_${i}, :recurrence_type_${i}, :scheduled_weekdays_${i}, :weekly_target_count_${i}, :due_date_${i}, :target_amount_x100_${i}, :unit_${i}, :progress_mode_${i}, :status_${i}, :sort_order_${i}, NULL, :created_at_${i}, :updated_at_${i})`,
        );
        params[`:id_${i}`] = row.id;
        params[`:user_id_${i}`] = row.user_id;
        params[`:goal_id_${i}`] = row.goal_id;
        params[`:milestone_id_${i}`] = row.milestone_id ?? null;
        params[`:title_${i}`] = row.title;
        params[`:recurrence_type_${i}`] = row.recurrence_type;
        params[`:scheduled_weekdays_${i}`] = toSqlJson(row.scheduled_weekdays ?? null);
        params[`:weekly_target_count_${i}`] = row.weekly_target_count ?? null;
        params[`:due_date_${i}`] = row.due_date ?? null;
        params[`:target_amount_x100_${i}`] = row.target_amount_x100 ?? null;
        params[`:unit_${i}`] = row.unit ?? null;
        params[`:progress_mode_${i}`] = row.progress_mode;
        params[`:status_${i}`] = row.status ?? 'active';
        params[`:sort_order_${i}`] = row.sort_order ?? i;
        params[`:created_at_${i}`] = row.created_at;
        params[`:updated_at_${i}`] = row.updated_at;
      });

      const res = await db.run(
        `INSERT INTO tasks (
           id, user_id, goal_id, milestone_id, title, recurrence_type,
           scheduled_weekdays, weekly_target_count, due_date, target_amount_x100,
           unit, progress_mode, status, sort_order, deleted_at, created_at, updated_at
         ) VALUES ${placeholders.join(', ')}
         RETURNING *`,
        params,
      );
      return res.rows.map(mapTaskRow);
    },

    async findByIdForUser(userId, taskId, { includeArchived = false } = {}) {
      const filter = includeArchived ? '' : 'AND deleted_at IS NULL';
      const row = await db.get(
        `SELECT * FROM tasks WHERE id = :id AND user_id = :user_id ${filter}`,
        { ':id': taskId, ':user_id': userId },
      );
      return mapTaskRow(row);
    },

    async listByGoalForUser(userId, goalId, { includeArchived = false } = {}) {
      const filter = includeArchived ? '' : 'AND deleted_at IS NULL';
      const rows = await db.all(
        `SELECT * FROM tasks
         WHERE user_id = :user_id AND goal_id = :goal_id ${filter}
         ORDER BY sort_order ASC, created_at ASC`,
        { ':user_id': userId, ':goal_id': goalId },
      );
      return rows.map(mapTaskRow);
    },

    async listActiveWithGoalForUser(userId, { goalId } = {}) {
      const goalClause = goalId ? 'AND t.goal_id = :goal_id' : '';
      const params = { ':user_id': userId };
      if (goalId) params[':goal_id'] = goalId;

      const rows = await db.all(
        `SELECT t.*, g.title AS goal_title
         FROM tasks t
         INNER JOIN goals g
           ON g.id = t.goal_id
          AND g.user_id = t.user_id
          AND g.deleted_at IS NULL
          AND g.status = 'active'
         WHERE t.user_id = :user_id
           AND t.deleted_at IS NULL
           AND t.status = 'active'
           ${goalClause}
         ORDER BY t.sort_order ASC, t.created_at ASC`,
        params,
      );
      return rows.map((row) => ({
        ...mapTaskRow(row),
        goal_title: row.goal_title,
      }));
    },

    async countActiveByGoalForUser(userId) {
      const rows = await db.all(
        `SELECT goal_id, COUNT(*) AS cnt
         FROM tasks
         WHERE user_id = :user_id AND deleted_at IS NULL AND status = 'active'
         GROUP BY goal_id`,
        { ':user_id': userId },
      );
      const map = new Map();
      for (const row of rows) {
        map.set(row.goal_id, Number(row.cnt));
      }
      return map;
    },

    async updateForUser(userId, taskId, patch, now) {
      const sets = [];
      const params = { ':id': taskId, ':user_id': userId, ':now': now };

      if (patch.milestone_id !== undefined) {
        sets.push('milestone_id = :milestone_id');
        params[':milestone_id'] = patch.milestone_id;
      }
      if (patch.title !== undefined) {
        sets.push('title = :title');
        params[':title'] = patch.title;
      }
      if (patch.scheduled_weekdays !== undefined) {
        sets.push('scheduled_weekdays = :scheduled_weekdays');
        params[':scheduled_weekdays'] = toSqlJson(patch.scheduled_weekdays);
      }
      if (patch.weekly_target_count !== undefined) {
        sets.push('weekly_target_count = :weekly_target_count');
        params[':weekly_target_count'] = patch.weekly_target_count;
      }
      if (patch.due_date !== undefined) {
        sets.push('due_date = :due_date');
        params[':due_date'] = patch.due_date;
      }
      if (patch.target_amount_x100 !== undefined) {
        sets.push('target_amount_x100 = :target_amount_x100');
        params[':target_amount_x100'] = patch.target_amount_x100;
      }
      if (patch.unit !== undefined) {
        sets.push('unit = :unit');
        params[':unit'] = patch.unit;
      }
      if (patch.status !== undefined) {
        sets.push('status = :status');
        params[':status'] = patch.status;
      }
      if (patch.sort_order !== undefined) {
        sets.push('sort_order = :sort_order');
        params[':sort_order'] = patch.sort_order;
      }

      sets.push('updated_at = :now');

      const milestoneScopeGuard =
        patch.milestone_id !== undefined && patch.milestone_id !== null
          ? `AND EXISTS (
               SELECT 1 FROM milestones m
               WHERE m.id = :milestone_id
                 AND m.user_id = :user_id
                 AND m.goal_id = tasks.goal_id
             )`
          : '';

      const res = await db.run(
        `UPDATE tasks
         SET ${sets.join(', ')}
         WHERE id = :id
           AND user_id = :user_id
           AND deleted_at IS NULL
           AND EXISTS (
             SELECT 1 FROM goals g
             WHERE g.id = tasks.goal_id AND g.user_id = :user_id AND g.deleted_at IS NULL
           )
           ${milestoneScopeGuard}
         RETURNING *`,
        params,
      );
      return mapTaskRow(res.rows[0] ?? null);
    },

    async archiveForUser(userId, taskId, now) {
      const res = await db.run(
        `UPDATE tasks
         SET status = 'archived', deleted_at = :now, updated_at = :now
         WHERE id = :id AND user_id = :user_id AND deleted_at IS NULL
         RETURNING *`,
        { ':id': taskId, ':user_id': userId, ':now': now },
      );
      return mapTaskRow(res.rows[0] ?? null);
    },

    async archiveByGoalForUser(userId, goalId, now) {
      const res = await db.run(
        `UPDATE tasks
         SET status = 'archived', deleted_at = :now, updated_at = :now
         WHERE user_id = :user_id AND goal_id = :goal_id AND deleted_at IS NULL`,
        { ':user_id': userId, ':goal_id': goalId, ':now': now },
      );
      return res.rowsAffected;
    },
  };
}
