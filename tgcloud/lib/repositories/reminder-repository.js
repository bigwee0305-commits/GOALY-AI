export function mapReminderRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    user_id: row.user_id,
    goal_id: row.goal_id ?? null,
    reminder_type: row.reminder_type,
    scheduled_for_date: row.scheduled_for_date,
    slot_key: row.slot_key,
    dedupe_key: row.dedupe_key,
    status: row.status,
    locked_by: row.locked_by ?? null,
    lease_expires_at: row.lease_expires_at ?? null,
    attempt_count: Number(row.attempt_count),
    max_attempts: Number(row.max_attempts),
    next_retry_at: row.next_retry_at ?? null,
    telegram_message_id: row.telegram_message_id != null ? Number(row.telegram_message_id) : null,
    error_code: row.error_code ?? null,
    error_message: row.error_message ?? null,
    sent_at: row.sent_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function createReminderRepository(db) {
  return {
    async enqueueDeduplicated(row) {
      const res = await db.run(
        `INSERT INTO reminder_deliveries (
           id, user_id, goal_id, reminder_type, scheduled_for_date, slot_key,
           dedupe_key, status, locked_by, lease_expires_at, attempt_count,
           max_attempts, next_retry_at, telegram_message_id, error_code,
           error_message, sent_at, created_at, updated_at
         ) VALUES (
           :id, :user_id, :goal_id, :reminder_type, :scheduled_for_date, :slot_key,
           :dedupe_key, 'pending', NULL, NULL, 0,
           :max_attempts, NULL, NULL, NULL,
           NULL, NULL, :now, :now
         )
         ON CONFLICT (dedupe_key) DO NOTHING
         RETURNING *`,
        {
          ':id': row.id,
          ':user_id': row.user_id,
          ':goal_id': row.goal_id ?? null,
          ':reminder_type': row.reminder_type,
          ':scheduled_for_date': row.scheduled_for_date,
          ':slot_key': row.slot_key,
          ':dedupe_key': row.dedupe_key,
          ':max_attempts': row.max_attempts ?? 3,
          ':now': row.now,
        },
      );
      return {
        inserted: res.rows.length > 0,
        row: mapReminderRow(res.rows[0] ?? null),
      };
    },

    async findById(id) {
      const row = await db.get('SELECT * FROM reminder_deliveries WHERE id = :id', { ':id': id });
      return mapReminderRow(row);
    },

    async findByDedupeKey(dedupeKey) {
      const row = await db.get(
        'SELECT * FROM reminder_deliveries WHERE dedupe_key = :dedupe_key',
        { ':dedupe_key': dedupeKey },
      );
      return mapReminderRow(row);
    },

    async findClaimablePending(now, limit = 25) {
      const rows = await db.all(
        `SELECT * FROM reminder_deliveries
         WHERE status = 'pending'
           AND attempt_count < max_attempts
           AND (next_retry_at IS NULL OR next_retry_at <= :now)
         ORDER BY created_at ASC, id ASC
         LIMIT :limit`,
        { ':now': now, ':limit': limit },
      );
      return rows.map(mapReminderRow);
    },

    /**
     * Shartli atomar claim (`pending -> processing`): parallel workerlardan faqat bittasi yutadi.
     */
    async claimAtomic(id, { workerId, leaseExpiresAt, now }) {
      const res = await db.run(
        `UPDATE reminder_deliveries
         SET status = 'processing',
             locked_by = :worker_id,
             lease_expires_at = :lease_expires_at,
             attempt_count = attempt_count + 1,
             next_retry_at = NULL,
             updated_at = :now
         WHERE id = :id
           AND status = 'pending'
           AND attempt_count < max_attempts
           AND (next_retry_at IS NULL OR next_retry_at <= :now)
         RETURNING *`,
        {
          ':id': id,
          ':worker_id': workerId,
          ':lease_expires_at': leaseExpiresAt,
          ':now': now,
        },
      );
      return mapReminderRow(res.rows[0] ?? null);
    },

    /**
     * Fencing token (`locked_by = :worker_id`) bilan `processing -> sent`.
     */
    async markSentAtomic(id, { workerId, telegramMessageId = null, now }) {
      const res = await db.run(
        `UPDATE reminder_deliveries
         SET status = 'sent',
             locked_by = NULL,
             lease_expires_at = NULL,
             next_retry_at = NULL,
             telegram_message_id = :telegram_message_id,
             error_code = NULL,
             error_message = NULL,
             sent_at = :now,
             updated_at = :now
         WHERE id = :id
           AND status = 'processing'
           AND locked_by = :worker_id
         RETURNING *`,
        {
          ':id': id,
          ':worker_id': workerId,
          ':telegram_message_id': telegramMessageId,
          ':now': now,
        },
      );
      return mapReminderRow(res.rows[0] ?? null);
    },

    /**
     * Faqat aniq Telegram 429 retry holati uchun (`attempt_count < max_attempts`).
     */
    async scheduleRetryAtomic(id, { workerId, nextRetryAt, errorCode, errorMessage, now }) {
      const res = await db.run(
        `UPDATE reminder_deliveries
         SET status = 'pending',
             locked_by = NULL,
             lease_expires_at = NULL,
             next_retry_at = :next_retry_at,
             error_code = :error_code,
             error_message = :error_message,
             updated_at = :now
         WHERE id = :id
           AND status = 'processing'
           AND locked_by = :worker_id
           AND attempt_count < max_attempts
         RETURNING *`,
        {
          ':id': id,
          ':worker_id': workerId,
          ':next_retry_at': nextRetryAt,
          ':error_code': errorCode,
          ':error_message': errorMessage ?? null,
          ':now': now,
        },
      );
      return mapReminderRow(res.rows[0] ?? null);
    },

    async markFailedAtomic(id, { workerId, errorCode, errorMessage, now }) {
      const res = await db.run(
        `UPDATE reminder_deliveries
         SET status = 'failed',
             locked_by = NULL,
             lease_expires_at = NULL,
             next_retry_at = NULL,
             error_code = :error_code,
             error_message = :error_message,
             updated_at = :now
         WHERE id = :id
           AND status = 'processing'
           AND locked_by = :worker_id
         RETURNING *`,
        {
          ':id': id,
          ':worker_id': workerId,
          ':error_code': errorCode,
          ':error_message': errorMessage ?? null,
          ':now': now,
        },
      );
      return mapReminderRow(res.rows[0] ?? null);
    },

    async markSkippedAtomic(id, { workerId, errorCode = null, errorMessage = null, now }) {
      const res = await db.run(
        `UPDATE reminder_deliveries
         SET status = 'skipped',
             locked_by = NULL,
             lease_expires_at = NULL,
             next_retry_at = NULL,
             error_code = :error_code,
             error_message = :error_message,
             updated_at = :now
         WHERE id = :id
           AND status = 'processing'
           AND locked_by = :worker_id
         RETURNING *`,
        {
          ':id': id,
          ':worker_id': workerId,
          ':error_code': errorCode,
          ':error_message': errorMessage,
          ':now': now,
        },
      );
      return mapReminderRow(res.rows[0] ?? null);
    },

    /**
     * AT-MOST-ONCE stale lease reaper: muddati o'tgan `processing` yozuvlarni
     * HECH QACHON qayta `pending` qilmaydi — faqat `LEASE_EXPIRED_AMBIGUOUS` bilan `failed` qiladi.
     */
    async reapStaleLeasesAtomic(now) {
      const res = await db.run(
        `UPDATE reminder_deliveries
         SET status = 'failed',
             locked_by = NULL,
             lease_expires_at = NULL,
             next_retry_at = NULL,
             error_code = 'LEASE_EXPIRED_AMBIGUOUS',
             error_message = 'Lease expired before delivery confirmation; not retried under at-most-once policy',
             updated_at = :now
         WHERE status = 'processing'
           AND lease_expires_at <= :now
         RETURNING id, user_id, dedupe_key`,
        { ':now': now },
      );
      return res.rows;
    },
  };
}
