-- Personal Diary entries (1 page per user per local date)
CREATE TABLE IF NOT EXISTS diary_entries (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  entry_date TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  mood TEXT NOT NULL DEFAULT 'calm',
  gratitude TEXT,
  tags TEXT NOT NULL DEFAULT '[]',
  paper_style TEXT NOT NULL DEFAULT 'lined',
  is_favorite INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, entry_date)
);

CREATE INDEX IF NOT EXISTS idx_diary_entries_user_date
  ON diary_entries (user_id, entry_date DESC);
