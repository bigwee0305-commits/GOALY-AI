import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const LOCAL_SCHEMA = `
PRAGMA foreign_keys = OFF;
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, telegram_id INTEGER NOT NULL UNIQUE, first_name TEXT NOT NULL,
  username TEXT, language_code TEXT NOT NULL DEFAULT 'uz', timezone TEXT NOT NULL DEFAULT 'Asia/Tashkent',
  reminder_enabled INTEGER NOT NULL DEFAULT 1, reminder_time_local TEXT NOT NULL DEFAULT '09:00',
  weekly_summary_enabled INTEGER NOT NULL DEFAULT 1, weekly_summary_weekday INTEGER NOT NULL DEFAULT 7,
  last_active_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS goals (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, description TEXT,
  goal_type TEXT NOT NULL, metric_mode TEXT NOT NULL, metric_direction TEXT NOT NULL DEFAULT 'increase',
  status TEXT NOT NULL DEFAULT 'active', priority TEXT NOT NULL DEFAULT 'medium', unit TEXT NOT NULL,
  start_value_x100 INTEGER NOT NULL DEFAULT 0, target_value_x100 INTEGER NOT NULL,
  current_value_x100 INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 0,
  start_date TEXT NOT NULL, deadline_date TEXT NOT NULL, planning_mode TEXT NOT NULL DEFAULT 'rule-based',
  planning_config TEXT NOT NULL DEFAULT '{}', metadata TEXT NOT NULL DEFAULT '{}', completed_at TEXT,
  deleted_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS milestones (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, goal_id TEXT NOT NULL, title TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0, target_value_x100 INTEGER, target_date TEXT,
  status TEXT NOT NULL DEFAULT 'pending', completed_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, goal_id TEXT NOT NULL, milestone_id TEXT,
  title TEXT NOT NULL, recurrence_type TEXT NOT NULL, scheduled_weekdays TEXT, weekly_target_count INTEGER,
  due_date TEXT, target_amount_x100 INTEGER, unit TEXT, progress_mode TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active', sort_order INTEGER NOT NULL DEFAULT 0, deleted_at TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS check_ins (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, goal_id TEXT NOT NULL, task_id TEXT,
  task_title_snapshot TEXT, entry_type TEXT NOT NULL, occurred_on TEXT NOT NULL, status TEXT NOT NULL,
  value_delta_x100 INTEGER, recorded_value_x100 INTEGER, note TEXT, idempotency_key TEXT NOT NULL,
  voided_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE(user_id, idempotency_key)
) STRICT;
CREATE TABLE IF NOT EXISTS reminder_deliveries (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, goal_id TEXT, task_id TEXT, reminder_type TEXT NOT NULL,
  dedupe_key TEXT NOT NULL UNIQUE, scheduled_for_date TEXT NOT NULL, scheduled_for_time TEXT,
  status TEXT NOT NULL, attempt_count INTEGER NOT NULL DEFAULT 0, max_attempts INTEGER NOT NULL DEFAULT 3,
  next_retry_at TEXT, locked_by TEXT, lease_expires_at TEXT, delivered_at TEXT, last_error_code TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS local_runner_state (
  key TEXT PRIMARY KEY, value TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS idx_goals_user_active ON goals(user_id, status, deadline_date) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_tasks_user_today ON tasks(user_id, status, recurrence_type, due_date) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_tasks_user_goal ON tasks(user_id, goal_id, sort_order) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_checkins_user_goal_active ON check_ins(user_id, goal_id, entry_type, occurred_on, created_at) WHERE voided_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_checkins_user_date_active ON check_ins(user_id, occurred_on) WHERE voided_at IS NULL;
`;

function normalizeParams(params = {}) {
  return Object.fromEntries(Object.entries(params).map(([key, value]) => [key, value ?? null]));
}

function cloneRow(row) {
  return row ? { ...row } : null;
}

export function createLocalSqliteDbAdapter(filePath) {
  const absolutePath = resolve(filePath);
  mkdirSync(dirname(absolutePath), { recursive: true });
  const sqlite = new DatabaseSync(absolutePath);
  sqlite.exec(LOCAL_SCHEMA);

  return {
    filePath: absolutePath,
    async run(query, params = {}) {
      const statement = sqlite.prepare(query);
      const bound = normalizeParams(params);
      if (/\bRETURNING\b/i.test(query)) {
        const rows = statement.all(bound).map((row) => ({ ...row }));
        return { rowsAffected: rows.length, lastInsertRowid: 0, rows };
      }
      const result = statement.run(bound);
      return {
        rowsAffected: Number(result.changes ?? 0),
        lastInsertRowid: Number(result.lastInsertRowid ?? 0),
        rows: [],
      };
    },
    async get(query, params = {}) {
      return cloneRow(sqlite.prepare(query).get(normalizeParams(params)));
    },
    async all(query, params = {}) {
      return sqlite.prepare(query).all(normalizeParams(params)).map((row) => ({ ...row }));
    },
    async loadUpdateOffset() {
      const row = sqlite.prepare('SELECT value FROM local_runner_state WHERE key = ?').get('update_offset');
      return row ? Number(row.value) : 0;
    },
    async saveUpdateOffset(offset) {
      sqlite.prepare(`INSERT INTO local_runner_state(key, value) VALUES('update_offset', ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(String(offset));
    },
    close() {
      sqlite.close();
    },
  };
}
