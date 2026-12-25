PRAGMA foreign_keys = ON;

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  telegram_id INTEGER NOT NULL UNIQUE CHECK (telegram_id > 0),
  first_name TEXT NOT NULL CHECK (length(trim(first_name)) > 0),
  username TEXT,
  language_code TEXT NOT NULL DEFAULT 'uz',
  timezone TEXT NOT NULL DEFAULT 'Asia/Tashkent',
  reminder_enabled INTEGER NOT NULL DEFAULT 1 CHECK (reminder_enabled IN (0,1)),
  reminder_time_local TEXT NOT NULL DEFAULT '09:00' CHECK (reminder_time_local GLOB '[0-2][0-9]:[0-5][0-9]' AND substr(reminder_time_local,1,2) <= '23'),
  weekly_summary_enabled INTEGER NOT NULL DEFAULT 1 CHECK (weekly_summary_enabled IN (0,1)),
  weekly_summary_weekday INTEGER NOT NULL DEFAULT 7 CHECK (weekly_summary_weekday BETWEEN 1 AND 7),
  last_active_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_users_reminders ON users(reminder_enabled, reminder_time_local, timezone);
CREATE INDEX idx_users_weekly_summary ON users(weekly_summary_enabled, weekly_summary_weekday, reminder_time_local, timezone);

CREATE TABLE goals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  description TEXT,
  goal_type TEXT NOT NULL CHECK (goal_type IN ('savings','reading','weight','language','running','business','custom')),
  metric_mode TEXT NOT NULL CHECK (metric_mode IN ('cumulative','measurement','habit')),
  metric_direction TEXT NOT NULL DEFAULT 'increase' CHECK (metric_direction IN ('increase','decrease','maintain')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','completed','archived')),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high')),
  unit TEXT NOT NULL CHECK (length(trim(unit)) > 0),
  start_value REAL NOT NULL DEFAULT 0,
  target_value REAL NOT NULL,
  current_value REAL NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  start_date TEXT NOT NULL,
  deadline_date TEXT NOT NULL CHECK (deadline_date >= start_date),
  planning_mode TEXT NOT NULL DEFAULT 'rule-based' CHECK (planning_mode IN ('rule-based','ai')),
  planning_config TEXT NOT NULL DEFAULT '{}',
  metadata TEXT NOT NULL DEFAULT '{}',
  completed_at TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(id,user_id),
  CHECK ((metric_direction <> 'maintain') OR metric_mode = 'measurement'),
  CHECK ((metric_direction <> 'increase' OR target_value > start_value) AND (metric_direction <> 'decrease' OR target_value < start_value)),
  CHECK ((deleted_at IS NULL) = (status <> 'archived'))
);
CREATE INDEX idx_goals_user_active ON goals(user_id,status,deadline_date) WHERE deleted_at IS NULL;
CREATE INDEX idx_goals_user_created ON goals(user_id,created_at) WHERE deleted_at IS NULL;

CREATE TABLE milestones (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  goal_id TEXT NOT NULL,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  target_value REAL,
  target_date TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','completed','skipped')),
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(id,user_id,goal_id),
  FOREIGN KEY(goal_id,user_id) REFERENCES goals(id,user_id) ON DELETE CASCADE
);
CREATE INDEX idx_milestones_user_goal_order ON milestones(user_id,goal_id,sort_order);

CREATE TABLE tasks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  goal_id TEXT NOT NULL,
  milestone_id TEXT,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  recurrence_type TEXT NOT NULL CHECK (recurrence_type IN ('once','daily','weekly')),
  scheduled_weekdays TEXT,
  weekly_target_count INTEGER,
  due_date TEXT,
  target_amount REAL,
  unit TEXT,
  progress_mode TEXT NOT NULL CHECK (progress_mode IN ('cumulative','measurement','habit')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','paused','archived')),
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(id,user_id,goal_id),
  FOREIGN KEY(goal_id,user_id) REFERENCES goals(id,user_id) ON DELETE CASCADE,
  FOREIGN KEY(milestone_id,user_id,goal_id) REFERENCES milestones(id,user_id,goal_id)
);
CREATE INDEX idx_tasks_user_today ON tasks(user_id,status,recurrence_type,due_date) WHERE deleted_at IS NULL;
CREATE INDEX idx_tasks_user_goal ON tasks(user_id,goal_id,sort_order) WHERE deleted_at IS NULL;

CREATE TABLE check_ins (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  goal_id TEXT NOT NULL,
  task_id TEXT,
  task_title_snapshot TEXT,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('cumulative','measurement','habit')),
  occurred_on TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('done','partial','skipped')),
  value_delta REAL,
  recorded_value REAL,
  note TEXT,
  idempotency_key TEXT NOT NULL,
  voided_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id,idempotency_key),
  FOREIGN KEY(goal_id,user_id) REFERENCES goals(id,user_id) ON DELETE CASCADE,
  FOREIGN KEY(task_id,user_id,goal_id) REFERENCES tasks(id,user_id,goal_id)
);
CREATE INDEX idx_checkins_user_goal_active ON check_ins(user_id,goal_id,entry_type,occurred_on,created_at) WHERE voided_at IS NULL;
CREATE INDEX idx_checkins_user_date_active ON check_ins(user_id,occurred_on) WHERE voided_at IS NULL;
CREATE INDEX idx_checkins_task_date_active ON check_ins(user_id,task_id,occurred_on) WHERE task_id IS NOT NULL AND voided_at IS NULL;

CREATE TABLE reminder_deliveries (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  goal_id TEXT,
  reminder_type TEXT NOT NULL CHECK (reminder_type IN ('daily_digest','weekly_summary','deadline_warning','streak_risk')),
  scheduled_for_date TEXT NOT NULL,
  slot_key TEXT NOT NULL,
  dedupe_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','sent','failed','skipped')),
  locked_by TEXT,
  lease_expires_at TEXT,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  next_retry_at TEXT,
  telegram_message_id INTEGER,
  error_code TEXT,
  error_message TEXT,
  sent_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(goal_id,user_id) REFERENCES goals(id,user_id),
  CHECK (attempt_count >= 0 AND max_attempts >= 1 AND attempt_count <= max_attempts),
  CHECK (status <> 'processing' OR (locked_by IS NOT NULL AND lease_expires_at IS NOT NULL)),
  CHECK (status <> 'sent' OR sent_at IS NOT NULL)
);
CREATE INDEX idx_reminder_claim ON reminder_deliveries(status,next_retry_at,created_at) WHERE status = 'pending';
CREATE INDEX idx_reminder_lease ON reminder_deliveries(lease_expires_at) WHERE status = 'processing';
CREATE INDEX idx_reminder_user_date ON reminder_deliveries(user_id,scheduled_for_date);
