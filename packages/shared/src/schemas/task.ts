import { z } from 'zod';
import { TASK_RECURRENCE_TYPES, TASK_STATUSES } from '../constants/index.js';
import { metricModeSchema } from './goal.js';
import {
  isoDateSchema,
  isoDateTimeSchema,
  positiveDecimalSchema,
  scheduledWeekdaysSchema,
  uuidSchema,
  weeklyTargetCountSchema,
} from './primitives.js';

export const taskRecurrenceTypeSchema = z.enum(TASK_RECURRENCE_TYPES);
export const taskStatusSchema = z.enum(TASK_STATUSES);

export const createTaskSchema = z
  .object({
    goal_id: uuidSchema,
    milestone_id: uuidSchema.nullable().default(null),
    title: z
      .string()
      .trim()
      .min(1, { error: 'Vazifa nomi bo‘sh bo‘lmasligi kerak' })
      .max(160, { error: 'Vazifa nomi 160 belgidan oshmasligi kerak' }),
    recurrence_type: taskRecurrenceTypeSchema,
    scheduled_weekdays: scheduledWeekdaysSchema.nullable().default(null),
    weekly_target_count: weeklyTargetCountSchema.nullable().default(null),
    due_date: isoDateSchema.nullable().default(null),
    target_amount: positiveDecimalSchema.nullable().default(null),
    unit: z.string().trim().min(1).max(32).nullable().default(null),
    progress_mode: metricModeSchema,
    sort_order: z.number().int().min(0).max(32767).default(0),
  })
  .strict()
  .superRefine((data, ctx) => {
    const hasWeekdays = data.scheduled_weekdays != null;
    const hasWeeklyTarget = data.weekly_target_count != null;
    const hasDueDate = data.due_date != null;

    if (data.recurrence_type === 'once') {
      if (hasWeekdays) {
        ctx.addIssue({
          code: 'custom',
          path: ['scheduled_weekdays'],
          message: 'once vazifada scheduled_weekdays ishlatilmaydi',
        });
      }
      if (hasWeeklyTarget) {
        ctx.addIssue({
          code: 'custom',
          path: ['weekly_target_count'],
          message: 'once vazifada weekly_target_count ishlatilmaydi',
        });
      }
    }

    if (data.recurrence_type === 'daily') {
      if (hasWeekdays) {
        ctx.addIssue({
          code: 'custom',
          path: ['scheduled_weekdays'],
          message: 'daily vazifada scheduled_weekdays ishlatilmaydi',
        });
      }
      if (hasWeeklyTarget) {
        ctx.addIssue({
          code: 'custom',
          path: ['weekly_target_count'],
          message: 'daily vazifada weekly_target_count ishlatilmaydi',
        });
      }
      if (hasDueDate) {
        ctx.addIssue({
          code: 'custom',
          path: ['due_date'],
          message: 'daily vazifada due_date ishlatilmaydi',
        });
      }
    }

    if (data.recurrence_type === 'weekly') {
      if (!hasWeekdays && !hasWeeklyTarget) {
        ctx.addIssue({
          code: 'custom',
          path: ['scheduled_weekdays'],
          message:
            'weekly vazifada scheduled_weekdays yoki weekly_target_count dan kamida biri berilishi shart',
        });
      }
      if (
        hasWeekdays &&
        hasWeeklyTarget &&
        data.scheduled_weekdays!.length !== data.weekly_target_count
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['weekly_target_count'],
          message: 'weekly_target_count scheduled_weekdays uzunligiga teng bo‘lishi kerak',
        });
      }
      if (hasDueDate) {
        ctx.addIssue({
          code: 'custom',
          path: ['due_date'],
          message: 'weekly vazifada due_date ishlatilmaydi',
        });
      }
    }
  });

export const updateTaskSchema = z
  .object({
    milestone_id: uuidSchema.nullable().optional(),
    title: z.string().trim().min(1).max(160).optional(),
    scheduled_weekdays: scheduledWeekdaysSchema.nullable().optional(),
    weekly_target_count: weeklyTargetCountSchema.nullable().optional(),
    due_date: isoDateSchema.nullable().optional(),
    target_amount: positiveDecimalSchema.nullable().optional(),
    unit: z.string().trim().min(1).max(32).nullable().optional(),
    status: z.enum(['active', 'paused', 'completed']).optional(),
    sort_order: z.number().int().min(0).max(32767).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (!Object.values(data).some((value) => value !== undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Yangilash uchun kamida bitta maydon yuborilishi kerak',
      });
    }

    if (
      data.scheduled_weekdays != null &&
      data.weekly_target_count != null &&
      data.scheduled_weekdays.length !== data.weekly_target_count
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['weekly_target_count'],
        message: 'weekly_target_count scheduled_weekdays uzunligiga teng bo‘lishi kerak',
      });
    }
  });

export const todayTasksQuerySchema = z
  .object({
    date: isoDateSchema.optional(),
    goal_id: uuidSchema.optional(),
  })
  .strict();

export const taskSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  goal_id: uuidSchema,
  milestone_id: uuidSchema.nullable(),
  title: z.string().min(1).max(160),
  recurrence_type: taskRecurrenceTypeSchema,
  scheduled_weekdays: scheduledWeekdaysSchema.nullable(),
  weekly_target_count: weeklyTargetCountSchema.nullable(),
  due_date: isoDateSchema.nullable(),
  target_amount: positiveDecimalSchema.nullable(),
  unit: z.string().nullable(),
  progress_mode: metricModeSchema,
  status: taskStatusSchema,
  sort_order: z.number().int().min(0),
  deleted_at: isoDateTimeSchema.nullable(),
  created_at: isoDateTimeSchema,
  updated_at: isoDateTimeSchema,
});
