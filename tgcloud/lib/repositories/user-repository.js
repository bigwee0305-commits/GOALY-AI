import { fromSqlBool, toSqlBool } from '../adapters/db.js';
import {
  DEFAULT_LANGUAGE_CODE,
  DEFAULT_REMINDER_TIME_LOCAL,
  DEFAULT_TIMEZONE,
  DEFAULT_WEEKLY_SUMMARY_WEEKDAY,
} from '../constants.js';

export function mapUserRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    telegram_id: Number(row.telegram_id),
    first_name: row.first_name,
    username: row.username ?? null,
    language_code: row.language_code,
    timezone: row.timezone,
    reminder_enabled: fromSqlBool(row.reminder_enabled),
    reminder_time_local: row.reminder_time_local,
    weekly_summary_enabled: fromSqlBool(row.weekly_summary_enabled),
    weekly_summary_weekday: Number(row.weekly_summary_weekday),
    last_active_at: row.last_active_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function createUserRepository(db) {
  return {
    async upsertFromTelegramUser({
      id,
      telegram_id,
      first_name,
      username = null,
      language_code = DEFAULT_LANGUAGE_CODE,
      timezone = DEFAULT_TIMEZONE,
      now,
    }) {
      const res = await db.run(
        `INSERT INTO users (
           id, telegram_id, first_name, username, language_code, timezone,
           reminder_enabled, reminder_time_local, weekly_summary_enabled,
           weekly_summary_weekday, last_active_at, created_at, updated_at
         ) VALUES (
           :id, :telegram_id, :first_name, :username, :language_code, :timezone,
           1, :reminder_time_local, 1, :weekly_summary_weekday, :now, :now, :now
         )
         ON CONFLICT (telegram_id) DO UPDATE SET
           first_name = excluded.first_name,
           username = excluded.username,
           last_active_at = excluded.last_active_at,
           updated_at = excluded.updated_at
         RETURNING *`,
        {
          ':id': id,
          ':telegram_id': telegram_id,
          ':first_name': first_name,
          ':username': username,
          ':language_code': language_code,
          ':timezone': timezone,
          ':reminder_time_local': DEFAULT_REMINDER_TIME_LOCAL,
          ':weekly_summary_weekday': DEFAULT_WEEKLY_SUMMARY_WEEKDAY,
          ':now': now,
        },
      );
      return mapUserRow(res.rows[0] ?? null);
    },

    async findById(userId) {
      const row = await db.get('SELECT * FROM users WHERE id = :id', { ':id': userId });
      return mapUserRow(row);
    },

    async findByTelegramId(telegramId) {
      const row = await db.get('SELECT * FROM users WHERE telegram_id = :telegram_id', {
        ':telegram_id': telegramId,
      });
      return mapUserRow(row);
    },

    async updateSettings(userId, patch, now) {
      const sets = [];
      const params = { ':id': userId, ':now': now };

      if (patch.language_code !== undefined) {
        sets.push('language_code = :language_code');
        params[':language_code'] = patch.language_code;
      }
      if (patch.timezone !== undefined) {
        sets.push('timezone = :timezone');
        params[':timezone'] = patch.timezone;
      }
      if (patch.reminder_enabled !== undefined) {
        sets.push('reminder_enabled = :reminder_enabled');
        params[':reminder_enabled'] = toSqlBool(patch.reminder_enabled);
      }
      if (patch.reminder_time_local !== undefined) {
        sets.push('reminder_time_local = :reminder_time_local');
        params[':reminder_time_local'] = patch.reminder_time_local;
      }
      if (patch.weekly_summary_enabled !== undefined) {
        sets.push('weekly_summary_enabled = :weekly_summary_enabled');
        params[':weekly_summary_enabled'] = toSqlBool(patch.weekly_summary_enabled);
      }
      if (patch.weekly_summary_weekday !== undefined) {
        sets.push('weekly_summary_weekday = :weekly_summary_weekday');
        params[':weekly_summary_weekday'] = patch.weekly_summary_weekday;
      }

      sets.push('updated_at = :now');

      const res = await db.run(
        `UPDATE users SET ${sets.join(', ')} WHERE id = :id RETURNING *`,
        params,
      );
      return mapUserRow(res.rows[0] ?? null);
    },

    async disableAllReminders(userId, now) {
      const res = await db.run(
        `UPDATE users
         SET reminder_enabled = 0, weekly_summary_enabled = 0, updated_at = :now
         WHERE id = :id
         RETURNING *`,
        { ':id': userId, ':now': now },
      );
      return mapUserRow(res.rows[0] ?? null);
    },

    async listReminderEnabledUsers({ limit = 200, offset = 0 } = {}) {
      const rows = await db.all(
        `SELECT * FROM users
         WHERE reminder_enabled = 1
         ORDER BY created_at ASC, id ASC
         LIMIT :limit OFFSET :offset`,
        { ':limit': limit, ':offset': offset },
      );
      return rows.map(mapUserRow);
    },

    async listWeeklySummaryEnabledUsers({ limit = 200, offset = 0 } = {}) {
      const rows = await db.all(
        `SELECT * FROM users
         WHERE weekly_summary_enabled = 1
         ORDER BY created_at ASC, id ASC
         LIMIT :limit OFFSET :offset`,
        { ':limit': limit, ':offset': offset },
      );
      return rows.map(mapUserRow);
    },
  };
}
