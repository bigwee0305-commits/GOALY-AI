-- Viral growth: Diary PIN lock, Referral PRO, and Buddy Challenges
ALTER TABLE users ADD COLUMN diary_pin_hash TEXT;
ALTER TABLE users ADD COLUMN referral_code TEXT;
ALTER TABLE users ADD COLUMN referred_by_user_id TEXT;
ALTER TABLE users ADD COLUMN pro_until TEXT;

CREATE TABLE IF NOT EXISTS referrals (
  id TEXT PRIMARY KEY NOT NULL,
  referrer_user_id TEXT NOT NULL,
  referred_user_id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_referrals_referrer
  ON referrals (referrer_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS challenges (
  id TEXT PRIMARY KEY NOT NULL,
  code TEXT NOT NULL UNIQUE,
  creator_user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  target_days INTEGER NOT NULL DEFAULT 21,
  unit TEXT NOT NULL DEFAULT 'kun',
  daily_target REAL NOT NULL DEFAULT 1,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS challenge_members (
  id TEXT PRIMARY KEY NOT NULL,
  challenge_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  completed_days INTEGER NOT NULL DEFAULT 0,
  streak_days INTEGER NOT NULL DEFAULT 0,
  last_completed_date TEXT,
  last_nudged_at TEXT,
  joined_at TEXT NOT NULL,
  UNIQUE (challenge_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_challenge_members_user
  ON challenge_members (user_id, joined_at DESC);
