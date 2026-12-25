import { z } from 'zod';
import { METRIC_MODES, TASK_RECURRENCE_TYPES } from '../constants/index.js';
import {
  decimalNumberSchema,
  isoDateSchema,
  positiveDecimalSchema,
  scheduledWeekdaysSchema,
  weeklyTargetCountSchema,
} from './primitives.js';

export const aiPlannedMilestoneSchema = z
  .object({
    title: z.string().trim().min(1).max(140),
    target_value: decimalNumberSchema.nullable().default(null),
    target_date: isoDateSchema.nullable().default(null),
  })
  .strict();

export const aiPlannedTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(160),
    recurrence_type: z.enum(TASK_RECURRENCE_TYPES),
    scheduled_weekdays: scheduledWeekdaysSchema.nullable().default(null),
    weekly_target_count: weeklyTargetCountSchema.nullable().default(null),
    due_date: isoDateSchema.nullable().default(null),
    target_amount: positiveDecimalSchema.nullable().default(null),
    unit: z.string().trim().min(1).max(32).nullable().default(null),
    progress_mode: z.enum(METRIC_MODES),
  })
  .strict();

export const customPlanSchema = z
  .object({
    milestones: z.array(aiPlannedMilestoneSchema).max(10).default([]),
    tasks: z.array(aiPlannedTaskSchema).max(12).default([]),
    notices: z.array(z.string().trim().min(1).max(300)).max(5).default([]),
  })
  .strict();

export const aiChatMessageSchema = z
  .object({
    role: z.enum(['user', 'assistant']),
    text: z
      .string()
      .trim()
      .min(1, { error: 'Xabar bo‘sh bo‘lmasligi kerak' })
      .max(600, { error: 'Xabar 600 belgidan oshmasligi kerak' }),
  })
  .strict();

export const aiGoalInterviewRequestSchema = z
  .object({
    messages: z
      .array(aiChatMessageSchema)
      .min(1, { error: 'Kamida bitta xabar yuborilishi kerak' })
      .max(12, { error: 'Suhbat uzunligi 12 xabardan oshmasligi kerak' }),
  })
  .strict();

export const aiCoachFocusSchema = z.enum(['daily', 'weekly', 'motivation']);

export const aiCoachRequestSchema = z
  .object({
    focus: aiCoachFocusSchema.default('daily'),
  })
  .strict();
