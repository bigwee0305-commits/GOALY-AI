export const APP_NAME = 'GOALY AI';
export const API_VERSION = 'v1';

export const DEFAULT_TIMEZONE = 'Asia/Tashkent';
export const DEFAULT_LANGUAGE_CODE = 'uz';
export const DEFAULT_REMINDER_TIME_LOCAL = '09:00';
export const DEFAULT_WEEKLY_SUMMARY_WEEKDAY = 7;
export const USER_GENDERS = Object.freeze(['male', 'female']);

export const VALUE_SCALE = 100;
export const MAX_NUMERIC_VALUE = 999_999_999_999.99;
export const MAX_SCALED_VALUE = 99_999_999_999_999;

export const GOAL_TYPES = Object.freeze([
  'savings',
  'reading',
  'weight',
  'language',
  'running',
  'business',
  'custom',
]);

export const GOAL_STATUSES = Object.freeze(['active', 'paused', 'completed', 'archived']);
export const GOAL_UPDATABLE_STATUSES = Object.freeze(['active', 'paused', 'completed']);
export const GOAL_PRIORITIES = Object.freeze(['low', 'medium', 'high']);
export const GOAL_HORIZONS = Object.freeze(['daily', 'weekly', 'monthly', 'yearly', 'ultimate']);
export const GOAL_VISUAL_THEMES = Object.freeze([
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
]);
export const METRIC_MODES = Object.freeze(['cumulative', 'measurement', 'habit']);
export const METRIC_DIRECTIONS = Object.freeze(['increase', 'decrease', 'maintain']);
export const PLANNING_ENGINE_MODES = Object.freeze(['rule-based', 'ai']);
export const PLANNING_CADENCES = Object.freeze(['daily', 'weekly']);

export const MILESTONE_STATUSES = Object.freeze([
  'pending',
  'in_progress',
  'completed',
  'skipped',
]);

export const TASK_RECURRENCE_TYPES = Object.freeze(['once', 'daily', 'weekly']);
export const TASK_STATUSES = Object.freeze(['active', 'completed', 'paused', 'archived']);
export const TASK_UPDATABLE_STATUSES = Object.freeze(['active', 'paused', 'completed']);

export const CHECK_IN_STATUSES = Object.freeze(['done', 'partial', 'skipped']);

export const PACE_STATUSES = Object.freeze(['ahead', 'on_track', 'behind']);
export const STATS_RANGES = Object.freeze(['7d', '30d', '90d']);

export const REMINDER_TYPES = Object.freeze([
  'daily_digest',
  'weekly_summary',
  'deadline_warning',
  'streak_risk',
]);

export const REMINDER_STATUSES = Object.freeze([
  'pending',
  'processing',
  'sent',
  'failed',
  'skipped',
]);

export const WEIGHT_UNITS = Object.freeze(['kg', 'lb']);
export const WEIGHT_LIMITS = Object.freeze({
  kg: Object.freeze({ min: 20, max: 300 }),
  lb: Object.freeze({ min: 44, max: 660 }),
});

export const TEXT_LIMITS = Object.freeze({
  FIRST_NAME_MAX: 128,
  USERNAME_MIN: 3,
  USERNAME_MAX: 64,
  LANGUAGE_CODE_MIN: 2,
  LANGUAGE_CODE_MAX: 10,
  TIMEZONE_MAX: 64,
  GOAL_TITLE_MAX: 120,
  GOAL_DESCRIPTION_MAX: 1000,
  UNIT_MAX: 32,
  MILESTONE_TITLE_MAX: 140,
  TASK_TITLE_MAX: 160,
  CHECK_IN_NOTE_MAX: 300,
  IDEMPOTENCY_KEY_MAX: 64,
  CURSOR_MAX: 256,
  PLANNING_MILESTONES_MAX: 20,
  PLANNING_TASKS_MAX: 50,
  SORT_ORDER_MAX: 32767,
  GOALS_LIST_LIMIT_DEFAULT: 20,
  GOALS_LIST_LIMIT_MAX: 50,
});

export const ERROR_CODES = Object.freeze({
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  NOT_FOUND: 'NOT_FOUND',
  FORBIDDEN: 'FORBIDDEN',
  CONFLICT: 'CONFLICT',
  IDEMPOTENCY_KEY_CONFLICT: 'IDEMPOTENCY_KEY_CONFLICT',
  INVALID_STATE: 'INVALID_STATE',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
});
