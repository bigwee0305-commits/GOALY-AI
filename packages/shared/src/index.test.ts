import { describe, expect, it } from 'vitest';
import {
  API_VERSION,
  APP_NAME,
  CHECK_IN_STATUSES,
  DEFAULT_TIMEZONE,
  GOAL_PRIORITIES,
  GOAL_STATUSES,
  GOAL_TYPES,
  METRIC_DIRECTIONS,
  METRIC_MODES,
  PLANNING_ENGINE_MODES,
  TASK_RECURRENCE_TYPES,
  TASK_STATUSES,
  createCheckInRequestSchema,
  createGoalSchema,
  createModeScopedCheckInSchema,
  createTaskSchema,
  ianaTimeZoneSchema,
  userPublicSchema,
} from './index.js';

describe('@goaly/shared exports', () => {
  it('exposes core app constants', () => {
    expect(APP_NAME).toBe('GOALY AI');
    expect(API_VERSION).toBe('v1');
    expect(DEFAULT_TIMEZONE).toBe('Asia/Tashkent');
  });

  it('exposes domain status, type, and engine constants', () => {
    expect(GOAL_TYPES).toEqual([
      'savings',
      'reading',
      'weight',
      'language',
      'running',
      'business',
      'custom',
    ]);
    expect(GOAL_STATUSES).toContain('active');
    expect(GOAL_PRIORITIES).toContain('high');
    expect(METRIC_MODES).toEqual(['cumulative', 'measurement', 'habit']);
    expect(METRIC_DIRECTIONS).toEqual(['increase', 'decrease', 'maintain']);
    expect(TASK_RECURRENCE_TYPES).toEqual(['once', 'daily', 'weekly']);
    expect(TASK_STATUSES).toEqual(['active', 'completed', 'paused', 'archived']);
    expect(CHECK_IN_STATUSES).toEqual(['done', 'partial', 'skipped']);
    expect(PLANNING_ENGINE_MODES).toEqual(['rule-based', 'ai']);
  });

  it('exports public Zod schemas from barrel entrypoint', () => {
    expect(typeof userPublicSchema.safeParse).toBe('function');
    expect(typeof createGoalSchema.safeParse).toBe('function');
    expect(typeof createTaskSchema.safeParse).toBe('function');
    expect(typeof createCheckInRequestSchema.safeParse).toBe('function');
    expect(typeof createModeScopedCheckInSchema).toBe('function');
    expect(typeof ianaTimeZoneSchema.safeParse).toBe('function');
  });
});
