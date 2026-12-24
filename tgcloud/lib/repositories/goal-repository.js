import { fromSqlJson, toSqlJson } from '../adapters/db.js';
import { fromScaledInt } from '../validation.js';

export function mapGoalRow(row) {
  if (!row) return null;
  const startValueX100 = Number(row.start_value_x100);
  const targetValueX100 = Number(row.target_value_x100);
  const currentValueX100 = Number(row.current_value_x100);
  return {
    id: row.id,
    user_id: row.user_id,
    title: row.title,
    description: row.description ?? null,
    goal_type: row.goal_type,
    metric_mode: row.metric_mode,
    metric_direction: row.metric_direction,
    status: row.status,
    priority: row.priority,
    unit: row.unit,
    start_value_x100: startValueX100,
    target_value_x100: targetValueX100,
    current_value_x100: currentValueX100,
    start_value: fromScaledInt(startValueX100),
    target_value: fromScaledInt(targetValueX100),
    current_value: fromScaledInt(currentValueX100),
    version: Number(row.version),
    start_date: row.start_date,
    deadline_date: row.deadline_date,
    planning_mode: row.planning_mode,
    planning_config: fromSqlJson(row.planning_config, {}),
    metadata: fromSqlJson(row.metadata, {}),
    completed_at: row.completed_at ?? null,
    deleted_at: row.deleted_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function encodeGoalCursor(row) {
  return `${row.created_at}|${row.id}`;
}

export function decodeGoalCursor(cursor) {
  if (typeof cursor !== 'string') return null;
  const idx = cursor.indexOf('|');
  if (idx <= 0 || idx === cursor.length - 1) return null;
  return { created_at: cursor.slice(0, idx), id: cursor.slice(idx + 1) };
}

export function createGoalRepository(db) {
  return {
    async create(row) {
      const res = await db.run(
        `INSERT INTO goals (
           id, user_id, title, description, goal_type, metric_mode, metric_direction,
           status, priority, unit, start_value_x100, target_value_x100, current_value_x100,
           version, start_date, deadline_date, planning_mode, planning_config, metadata,
           completed_at, deleted_at, created_at, updated_at
         ) VALUES (
           :id, :user_id, :title, :description, :goal_type, :metric_mode, :metric_direction,
           :status, :priority, :unit, :start_value_x100, :target_value_x100, :current_value_x100,
           0, :start_date, :deadline_date, :planning_mode, :planning_config, :metadata,
           NULL, NULL, :created_at, :updated_at
         )
         RETURNING *`,
        {
          ':id': row.id,
          ':user_id': row.user_id,
          ':title': row.title,
          ':description': row.description ?? null,
          ':goal_type': row.goal_type,
          ':metric_mode': row.metric_mode,
          ':metric_direction': row.metric_direction,
          ':status': row.status ?? 'active',
          ':priority': row.priority ?? 'medium',
          ':unit': row.unit,
          ':start_value_x100': row.start_value_x100,
          ':target_value_x100': row.target_value_x100,
          ':current_value_x100': row.current_value_x100 ?? row.start_value_x100,
          ':start_date': row.start_date,
          ':deadline_date': row.deadline_date,
          ':planning_mode': row.planning_mode ?? 'rule-based',
          ':planning_config': toSqlJson(row.planning_config ?? {}),
          ':metadata': toSqlJson(row.metadata ?? {}),
          ':created_at': row.created_at,
          ':updated_at': row.updated_at,
        },
      );
      return mapGoalRow(res.rows[0] ?? null);
    },

    async findByIdForUser(userId, goalId, { includeArchived = false } = {}) {
      const filter = includeArchived ? '' : 'AND deleted_at IS NULL';
      const row = await db.get(
        `SELECT * FROM goals WHERE id = :id AND user_id = :user_id ${filter}`,
        { ':id': goalId, ':user_id': userId },
      );
      return mapGoalRow(row);
    },

    async listForUser(userId, { status, goal_type, priority, limit = 20, cursor } = {}) {
      const where = ['user_id = :user_id'];
      const params = { ':user_id': userId, ':limit': limit + 1 };

      if (status === 'archived') {
        where.push("status = 'archived' AND deleted_at IS NOT NULL");
      } else {
        where.push('deleted_at IS NULL');
        if (status) {
          where.push('status = :status');
          params[':status'] = status;
        }
      }

      if (goal_type) {
        where.push('goal_type = :goal_type');
        params[':goal_type'] = goal_type;
      }
      if (priority) {
        where.push('priority = :priority');
        params[':priority'] = priority;
      }

      if (cursor) {
        const parsed = decodeGoalCursor(cursor);
        if (parsed) {
          where.push('(created_at < :cursor_created_at OR (created_at = :cursor_created_at AND id < :cursor_id))');
          params[':cursor_created_at'] = parsed.created_at;
          params[':cursor_id'] = parsed.id;
        }
      }

      const rows = await db.all(
        `SELECT * FROM goals
         WHERE ${where.join(' AND ')}
         ORDER BY created_at DESC, id DESC
         LIMIT :limit`,
        params,
      );

      const hasMore = rows.length > limit;
      const sliced = hasMore ? rows.slice(0, limit) : rows;
      const items = sliced.map(mapGoalRow);
      const nextCursor = hasMore ? encodeGoalCursor(items[items.length - 1]) : null;
      return { items, next_cursor: nextCursor };
    },

    async listAllNonArchivedForUser(userId) {
      const rows = await db.all(
        `SELECT * FROM goals
         WHERE user_id = :user_id AND deleted_at IS NULL
         ORDER BY created_at DESC, id DESC`,
        { ':user_id': userId },
      );
      return rows.map(mapGoalRow);
    },

    async updateForUser(userId, goalId, patch, { expectedVersion, now } = {}) {
      const sets = [];
      const params = { ':id': goalId, ':user_id': userId, ':now': now };

      if (patch.title !== undefined) {
        sets.push('title = :title');
        params[':title'] = patch.title;
      }
      if (patch.description !== undefined) {
        sets.push('description = :description');
        params[':description'] = patch.description;
      }
      if (patch.priority !== undefined) {
        sets.push('priority = :priority');
        params[':priority'] = patch.priority;
      }
      if (patch.status !== undefined) {
        sets.push('status = :status');
        params[':status'] = patch.status;
      }
      if (patch.completed_at !== undefined) {
        sets.push('completed_at = :completed_at');
        params[':completed_at'] = patch.completed_at;
      }
      if (patch.target_value_x100 !== undefined) {
        sets.push('target_value_x100 = :target_value_x100');
        params[':target_value_x100'] = patch.target_value_x100;
      }
      if (patch.deadline_date !== undefined) {
        sets.push('deadline_date = :deadline_date');
        params[':deadline_date'] = patch.deadline_date;
      }
      if (patch.planning_config !== undefined) {
        sets.push('planning_config = :planning_config');
        params[':planning_config'] = toSqlJson(patch.planning_config);
      }

      sets.push('version = version + 1');
      sets.push('updated_at = :now');

      const versionGuard =
        expectedVersion !== undefined ? 'AND version = :expected_version' : '';
      if (expectedVersion !== undefined) {
        params[':expected_version'] = expectedVersion;
      }

      const res = await db.run(
        `UPDATE goals
         SET ${sets.join(', ')}
         WHERE id = :id AND user_id = :user_id AND deleted_at IS NULL ${versionGuard}
         RETURNING *`,
        params,
      );
      return mapGoalRow(res.rows[0] ?? null);
    },

    /**
     * Bitta atomar correlated-subquery UPDATE orqali `goals.current_value_x100` ni
     * Source of Truth (`check_ins`, `voided_at IS NULL`) dan qayta hisoblaydi.
     * Hech qachon incremental delta ishlatmaydi — parallel check-inlarda lost update yo'q.
     */
    async recomputeCurrentValueAtomic(
      userId,
      goalId,
      { now, partialCountsForHabitProgress = true } = {},
    ) {
      const habitStatusList = partialCountsForHabitProgress ? "('done', 'partial')" : "('done')";
      const res = await db.run(
        `UPDATE goals
         SET current_value_x100 = CASE
               WHEN metric_mode = 'cumulative' AND metric_direction = 'decrease' THEN
                 start_value_x100 - COALESCE((
                   SELECT SUM(c.value_delta_x100)
                   FROM check_ins c
                   WHERE c.user_id = goals.user_id
                     AND c.goal_id = goals.id
                     AND c.entry_type = 'cumulative'
                     AND c.status IN ('done', 'partial')
                     AND c.voided_at IS NULL
                 ), 0)
               WHEN metric_mode = 'cumulative' THEN
                 start_value_x100 + COALESCE((
                   SELECT SUM(c.value_delta_x100)
                   FROM check_ins c
                   WHERE c.user_id = goals.user_id
                     AND c.goal_id = goals.id
                     AND c.entry_type = 'cumulative'
                     AND c.status IN ('done', 'partial')
                     AND c.voided_at IS NULL
                 ), 0)
               WHEN metric_mode = 'measurement' THEN
                 COALESCE((
                   SELECT c.recorded_value_x100
                   FROM check_ins c
                   WHERE c.user_id = goals.user_id
                     AND c.goal_id = goals.id
                     AND c.entry_type = 'measurement'
                     AND c.status = 'done'
                     AND c.voided_at IS NULL
                   ORDER BY c.occurred_on DESC, c.created_at DESC, c.id DESC
                   LIMIT 1
                 ), start_value_x100)
               WHEN metric_mode = 'habit' THEN
                 (
                   SELECT COUNT(DISTINCT c.occurred_on) * 100
                   FROM check_ins c
                   WHERE c.user_id = goals.user_id
                     AND c.goal_id = goals.id
                     AND c.entry_type = 'habit'
                     AND c.status IN ${habitStatusList}
                     AND c.voided_at IS NULL
                 )
               ELSE current_value_x100
             END,
             version = version + 1,
             updated_at = :now
         WHERE id = :goal_id
           AND user_id = :user_id
           AND deleted_at IS NULL
         RETURNING *`,
        {
          ':goal_id': goalId,
          ':user_id': userId,
          ':now': now,
        },
      );
      return mapGoalRow(res.rows[0] ?? null);
    },

    async archiveForUser(userId, goalId, now) {
      const res = await db.run(
        `UPDATE goals
         SET status = 'archived', deleted_at = :now, version = version + 1, updated_at = :now
         WHERE id = :id AND user_id = :user_id AND deleted_at IS NULL
         RETURNING *`,
        { ':id': goalId, ':user_id': userId, ':now': now },
      );
      return mapGoalRow(res.rows[0] ?? null);
    },

    /**
     * Faqat auto-plan yaratish qisman uzilib qolganda kompensatsion tozalash uchun.
     */
    async hardDeleteForCleanup(userId, goalId) {
      await db.run('DELETE FROM tasks WHERE user_id = :user_id AND goal_id = :goal_id', {
        ':user_id': userId,
        ':goal_id': goalId,
      });
      await db.run('DELETE FROM milestones WHERE user_id = :user_id AND goal_id = :goal_id', {
        ':user_id': userId,
        ':goal_id': goalId,
      });
      await db.run('DELETE FROM goals WHERE user_id = :user_id AND id = :goal_id', {
        ':user_id': userId,
        ':goal_id': goalId,
      });
    },
  };
}
