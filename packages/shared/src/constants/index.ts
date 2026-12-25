export const APP_NAME = 'GOALY AI' as const;
export const API_VERSION = 'v1' as const;

export const DEFAULT_TIMEZONE = 'Asia/Tashkent' as const;
export const DEFAULT_LANGUAGE_CODE = 'uz' as const;
export const DEFAULT_REMINDER_TIME_LOCAL = '09:00' as const;
export const DEFAULT_WEEKLY_SUMMARY_WEEKDAY = 7 as const;
export const USER_GENDERS = ['male', 'female'] as const;

export const DIARY_MOODS = ['great', 'happy', 'calm', 'thoughtful', 'tired', 'sad'] as const;
export const DIARY_PAPER_STYLES = ['lined', 'dotted', 'blank'] as const;

export const MAX_NUMERIC_VALUE = 999_999_999_999.99;

export const GOAL_TYPES = [
  'savings',
  'reading',
  'weight',
  'language',
  'running',
  'business',
  'custom',
] as const;

export const GOAL_STATUSES = ['active', 'paused', 'completed', 'archived'] as const;
export const GOAL_PRIORITIES = ['low', 'medium', 'high'] as const;
export const GOAL_HORIZONS = ['daily', 'weekly', 'monthly', 'yearly', 'ultimate'] as const;
export const GOAL_VISUAL_THEMES = [
  'water',
  'prayer',
  'savings',
  'book',
  'running',
  'fitness',
  'language',
  'coding',
  'habit',
  'family',
  'health',
  'vision',
] as const;
export const METRIC_MODES = ['cumulative', 'measurement', 'habit'] as const;
export const METRIC_DIRECTIONS = ['increase', 'decrease', 'maintain'] as const;
export const PLANNING_ENGINE_MODES = ['rule-based', 'ai'] as const;

export const MILESTONE_STATUSES = ['pending', 'in_progress', 'completed', 'skipped'] as const;

export const TASK_RECURRENCE_TYPES = ['once', 'daily', 'weekly'] as const;
export const TASK_STATUSES = ['active', 'completed', 'paused', 'archived'] as const;

export const CHECK_IN_STATUSES = ['done', 'partial', 'skipped'] as const;

export const PACE_STATUSES = ['ahead', 'on_track', 'behind'] as const;
export const STATS_RANGES = ['7d', '30d', '90d'] as const;

export const REMINDER_TYPES = [
  'daily_digest',
  'weekly_summary',
  'deadline_warning',
  'streak_risk',
] as const;
export const REMINDER_STATUSES = ['pending', 'processing', 'sent', 'failed', 'skipped'] as const;

export const WEIGHT_UNITS = ['kg', 'lb'] as const;
export const WEIGHT_LIMITS = {
  kg: { min: 20, max: 300 },
  lb: { min: 44, max: 660 },
} as const;
