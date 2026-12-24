import { fromScaledInt } from '../validation.js';

export function mapMilestoneRow(row) {
  if (!row) return null;
  const targetValueX100 = row.target_value_x100 != null ? Number(row.target_value_x100) : null;
  return {
    id: row.id,
    user_id: row.user_id,
    goal_id: row.goal_id,
    title: row.title,
    sort_order: Number(row.sort_order),
    target_value_x100: targetValueX100,
    target_value: targetValueX100 !== null ? fromScaledInt(targetValueX100) : null,
    target_date: row.target_date ?? null,
    status: row.status,
    completed_at: row.completed_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function createMilestoneRepository(db) {
  return {
    /**
     * Parent goal ownership va soft-delete holatini bitta SQL statement ichida tekshiradi.
     */
    async createAtomicForUser(row) {
      const res = await db.run(
        `INSERT INTO milestones (
           id, user_id, goal_id, title, sort_order, target_value_x100,
           target_date, status, completed_at, created_at, updated_at
         )
         SELECT
           :id, g.user_id, g.id, :title, :sort_order, :target_value_x100,
           :target_date, :status, NULL, :created_at, :updated_at
         FROM goals g
         WHERE g.id = :goal_id AND g.user_id = :user_id AND g.deleted_at IS NULL
         RETURNING *`,
        {
          ':id': row.id,
          ':user_id': row.user_id,
          ':goal_id': row.goal_id,
          ':title': row.title,
          ':sort_order': row.sort_order ?? 0,
          ':target_value_x100': row.target_value_x100 ?? null,
          ':target_date': row.target_date ?? null,
          ':status': row.status ?? 'pending',
          ':created_at': row.created_at,
          ':updated_at': row.updated_at,
        },
      );
      return mapMilestoneRow(res.rows[0] ?? null);
    },

    async createBatch(rows) {
      if (!rows.length) return [];
      const placeholders = [];
      const params = {};
      rows.forEach((row, i) => {
        placeholders.push(
          `(:id_${i}, :user_id_${i}, :goal_id_${i}, :title_${i}, :sort_order_${i}, :target_value_x100_${i}, :target_date_${i}, :status_${i}, NULL, :created_at_${i}, :updated_at_${i})`,
        );
        params[`:id_${i}`] = row.id;
        params[`:user_id_${i}`] = row.user_id;
        params[`:goal_id_${i}`] = row.goal_id;
        params[`:title_${i}`] = row.title;
        params[`:sort_order_${i}`] = row.sort_order ?? i;
        params[`:target_value_x100_${i}`] = row.target_value_x100 ?? null;
        params[`:target_date_${i}`] = row.target_date ?? null;
        params[`:status_${i}`] = row.status ?? 'pending';
        params[`:created_at_${i}`] = row.created_at;
        params[`:updated_at_${i}`] = row.updated_at;
      });

      const res = await db.run(
        `INSERT INTO milestones (
           id, user_id, goal_id, title, sort_order, target_value_x100,
           target_date, status, completed_at, created_at, updated_at
         ) VALUES ${placeholders.join(', ')}
         RETURNING *`,
        params,
      );
      return res.rows.map(mapMilestoneRow);
    },

    async findByIdForUser(userId, milestoneId) {
      const row = await db.get(
        'SELECT * FROM milestones WHERE id = :id AND user_id = :user_id',
        { ':id': milestoneId, ':user_id': userId },
      );
      return mapMilestoneRow(row);
    },

    async listByGoalForUser(userId, goalId) {
      const rows = await db.all(
        `SELECT * FROM milestones
         WHERE user_id = :user_id AND goal_id = :goal_id
         ORDER BY sort_order ASC, created_at ASC`,
        { ':user_id': userId, ':goal_id': goalId },
      );
      return rows.map(mapMilestoneRow);
    },

    async updateForUser(userId, milestoneId, patch, now) {
      const sets = [];
      const params = { ':id': milestoneId, ':user_id': userId, ':now': now };

      if (patch.title !== undefined) {
        sets.push('title = :title');
        params[':title'] = patch.title;
      }
      if (patch.sort_order !== undefined) {
        sets.push('sort_order = :sort_order');
        params[':sort_order'] = patch.sort_order;
      }
      if (patch.target_value_x100 !== undefined) {
        sets.push('target_value_x100 = :target_value_x100');
        params[':target_value_x100'] = patch.target_value_x100;
      }
      if (patch.target_date !== undefined) {
        sets.push('target_date = :target_date');
        params[':target_date'] = patch.target_date;
      }
      if (patch.status !== undefined) {
        sets.push('status = :status');
        params[':status'] = patch.status;
      }
      if (patch.completed_at !== undefined) {
        sets.push('completed_at = :completed_at');
        params[':completed_at'] = patch.completed_at;
      }

      sets.push('updated_at = :now');

      const res = await db.run(
        `UPDATE milestones
         SET ${sets.join(', ')}
         WHERE id = :id
           AND user_id = :user_id
           AND EXISTS (
             SELECT 1 FROM goals g
             WHERE g.id = milestones.goal_id AND g.user_id = :user_id AND g.deleted_at IS NULL
           )
         RETURNING *`,
        params,
      );
      return mapMilestoneRow(res.rows[0] ?? null);
    },

    /**
     * Foreign keys o'chiq bo'lgani uchun avval child tasks.milestone_id ni NULL qiladi,
     * so'ng milestone qatorini o'chiradi.
     */
    async deleteForUser(userId, milestoneId, now) {
      await db.run(
        `UPDATE tasks
         SET milestone_id = NULL, updated_at = :now
         WHERE user_id = :user_id AND milestone_id = :milestone_id`,
        { ':user_id': userId, ':milestone_id': milestoneId, ':now': now },
      );

      const res = await db.run(
        `DELETE FROM milestones
         WHERE id = :id AND user_id = :user_id
         RETURNING *`,
        { ':id': milestoneId, ':user_id': userId },
      );
      return mapMilestoneRow(res.rows[0] ?? null);
    },

    async deletePendingByGoalForUser(userId, goalId, now) {
      await db.run(
        `UPDATE tasks
         SET milestone_id = NULL, updated_at = :now
         WHERE user_id = :user_id
           AND goal_id = :goal_id
           AND milestone_id IN (
             SELECT id FROM milestones
             WHERE user_id = :user_id AND goal_id = :goal_id AND status = 'pending'
           )`,
        { ':user_id': userId, ':goal_id': goalId, ':now': now },
      );

      await db.run(
        `DELETE FROM milestones
         WHERE user_id = :user_id AND goal_id = :goal_id AND status = 'pending'`,
        { ':user_id': userId, ':goal_id': goalId },
      );
    },
  };
}
