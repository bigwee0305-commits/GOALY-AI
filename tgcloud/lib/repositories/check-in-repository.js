import { fromScaledInt } from '../validation.js';

export function mapCheckInRow(row) {
  if (!row) return null;
  const valueDeltaX100 = row.value_delta_x100 != null ? Number(row.value_delta_x100) : null;
  const recordedValueX100 = row.recorded_value_x100 != null ? Number(row.recorded_value_x100) : null;
  return {
    id: row.id,
    user_id: row.user_id,
    goal_id: row.goal_id,
    task_id: row.task_id ?? null,
    task_title_snapshot: row.task_title_snapshot ?? null,
    entry_type: row.entry_type,
    occurred_on: row.occurred_on,
    status: row.status,
    value_delta_x100: valueDeltaX100,
    recorded_value_x100: recordedValueX100,
    value_delta: valueDeltaX100 !== null ? fromScaledInt(valueDeltaX100) : null,
    recorded_value: recordedValueX100 !== null ? fromScaledInt(recordedValueX100) : null,
    note: row.note ?? null,
    idempotency_key: row.idempotency_key,
    voided_at: row.voided_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function createCheckInRepository(db) {
  return {
    /**
     * Check-in yaratish + parent goal ownership/active + optional task ownership/scope/active
     * + `(user_id, idempotency_key)` unikaligini BITTA atomar SQL statementda bajaradi.
     */
    async insertAtomicForUser(row) {
      const res = await db.run(
        `INSERT INTO check_ins (
           id, user_id, goal_id, task_id, task_title_snapshot, entry_type,
           occurred_on, status, value_delta_x100, recorded_value_x100,
           note, idempotency_key, voided_at, created_at, updated_at
         )
         SELECT
           :id, g.user_id, g.id, :task_id, :task_title_snapshot, :entry_type,
           :occurred_on, :status, :value_delta_x100, :recorded_value_x100,
           :note, :idempotency_key, NULL, :created_at, :updated_at
         FROM goals g
         WHERE g.id = :goal_id
           AND g.user_id = :user_id
           AND g.deleted_at IS NULL
           AND (
             :task_id IS NULL OR EXISTS (
               SELECT 1 FROM tasks t
               WHERE t.id = :task_id
                 AND t.user_id = :user_id
                 AND t.goal_id = g.id
                 AND t.deleted_at IS NULL
             )
           )
         ON CONFLICT (user_id, idempotency_key) DO NOTHING
         RETURNING *`,
        {
          ':id': row.id,
          ':user_id': row.user_id,
          ':goal_id': row.goal_id,
          ':task_id': row.task_id ?? null,
          ':task_title_snapshot': row.task_title_snapshot ?? null,
          ':entry_type': row.entry_type,
          ':occurred_on': row.occurred_on,
          ':status': row.status,
          ':value_delta_x100': row.value_delta_x100 ?? null,
          ':recorded_value_x100': row.recorded_value_x100 ?? null,
          ':note': row.note ?? null,
          ':idempotency_key': row.idempotency_key,
          ':created_at': row.created_at,
          ':updated_at': row.updated_at,
        },
      );

      if (res.rows.length > 0) {
        return { inserted: true, row: mapCheckInRow(res.rows[0]) };
      }
      return { inserted: false, row: null };
    },

    async findByIdempotencyKey(userId, idempotencyKey) {
      const row = await db.get(
        `SELECT * FROM check_ins
         WHERE user_id = :user_id AND idempotency_key = :idempotency_key`,
        { ':user_id': userId, ':idempotency_key': idempotencyKey },
      );
      return mapCheckInRow(row);
    },

    async findByIdForUser(userId, checkInId) {
      const row = await db.get(
        'SELECT * FROM check_ins WHERE id = :id AND user_id = :user_id',
        { ':id': checkInId, ':user_id': userId },
      );
      return mapCheckInRow(row);
    },

    async listByGoalForUser(userId, goalId, { limit = 50, includeVoided = false } = {}) {
      const filter = includeVoided ? '' : 'AND voided_at IS NULL';
      const rows = await db.all(
        `SELECT * FROM check_ins
         WHERE user_id = :user_id AND goal_id = :goal_id ${filter}
         ORDER BY occurred_on DESC, created_at DESC, id DESC
         LIMIT :limit`,
        { ':user_id': userId, ':goal_id': goalId, ':limit': limit },
      );
      return rows.map(mapCheckInRow);
    },

    async listAllActiveByGoalForUser(userId, goalId) {
      const rows = await db.all(
        `SELECT * FROM check_ins
         WHERE user_id = :user_id AND goal_id = :goal_id AND voided_at IS NULL
         ORDER BY occurred_on DESC, created_at DESC, id DESC`,
        { ':user_id': userId, ':goal_id': goalId },
      );
      return rows.map(mapCheckInRow);
    },

    async listActiveByUserDate(userId, isoDate) {
      const rows = await db.all(
        `SELECT * FROM check_ins
         WHERE user_id = :user_id AND occurred_on = :occurred_on AND voided_at IS NULL
         ORDER BY created_at ASC, id ASC`,
        { ':user_id': userId, ':occurred_on': isoDate },
      );
      return rows.map(mapCheckInRow);
    },

    async listActiveByUserDateRange(userId, startDate, endDate) {
      const rows = await db.all(
        `SELECT * FROM check_ins
         WHERE user_id = :user_id
           AND occurred_on >= :start_date
           AND occurred_on <= :end_date
           AND voided_at IS NULL
         ORDER BY occurred_on ASC, created_at ASC, id ASC`,
        { ':user_id': userId, ':start_date': startDate, ':end_date': endDate },
      );
      return rows.map(mapCheckInRow);
    },

    async listAllActiveByUser(userId) {
      const rows = await db.all(
        `SELECT * FROM check_ins
         WHERE user_id = :user_id AND voided_at IS NULL
         ORDER BY occurred_on ASC, created_at ASC, id ASC`,
        { ':user_id': userId },
      );
      return rows.map(mapCheckInRow);
    },

    async updateForUser(userId, checkInId, resolved, now) {
      const res = await db.run(
        `UPDATE check_ins
         SET status = :status,
             value_delta_x100 = :value_delta_x100,
             recorded_value_x100 = :recorded_value_x100,
             occurred_on = :occurred_on,
             note = :note,
             updated_at = :now
         WHERE id = :id
           AND user_id = :user_id
           AND voided_at IS NULL
           AND EXISTS (
             SELECT 1 FROM goals g
             WHERE g.id = check_ins.goal_id AND g.user_id = :user_id AND g.deleted_at IS NULL
           )
         RETURNING *`,
        {
          ':id': checkInId,
          ':user_id': userId,
          ':status': resolved.status,
          ':value_delta_x100': resolved.value_delta_x100 ?? null,
          ':recorded_value_x100': resolved.recorded_value_x100 ?? null,
          ':occurred_on': resolved.occurred_on,
          ':note': resolved.note ?? null,
          ':now': now,
        },
      );
      return mapCheckInRow(res.rows[0] ?? null);
    },

    async voidForUser(userId, checkInId, now) {
      const res = await db.run(
        `UPDATE check_ins
         SET voided_at = :now, updated_at = :now
         WHERE id = :id
           AND user_id = :user_id
           AND voided_at IS NULL
           AND EXISTS (
             SELECT 1 FROM goals g
             WHERE g.id = check_ins.goal_id AND g.user_id = :user_id AND g.deleted_at IS NULL
           )
         RETURNING *`,
        { ':id': checkInId, ':user_id': userId, ':now': now },
      );
      return mapCheckInRow(res.rows[0] ?? null);
    },
  };
}
