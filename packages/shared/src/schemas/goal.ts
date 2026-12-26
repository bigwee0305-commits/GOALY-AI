import { z } from 'zod';
import {
  GOAL_HORIZONS,
  GOAL_PRIORITIES,
  GOAL_STATUSES,
  GOAL_TYPES,
  GOAL_VISUAL_THEMES,
  METRIC_DIRECTIONS,
  METRIC_MODES,
  MILESTONE_STATUSES,
  PACE_STATUSES,
  PLANNING_ENGINE_MODES,
  WEIGHT_LIMITS,
  WEIGHT_UNITS,
} from '../constants/index.js';
import {
  decimalNumberSchema,
  isoDateSchema,
  isoDateTimeSchema,
  nonNegativeDecimalSchema,
  nullableTrimmedTextSchema,
  positiveDecimalSchema,
  scheduledWeekdaysSchema,
  uuidSchema,
  weekdaySchema,
  weeklyTargetCountSchema,
} from './primitives.js';
import { customPlanSchema } from './ai.js';

export const goalTypeSchema = z.enum(GOAL_TYPES);
export const goalStatusSchema = z.enum(GOAL_STATUSES);
export const goalPrioritySchema = z.enum(GOAL_PRIORITIES);
export const goalHorizonSchema = z.enum(GOAL_HORIZONS);
export const goalVisualThemeSchema = z.enum(GOAL_VISUAL_THEMES);
export const metricModeSchema = z.enum(METRIC_MODES);
export const metricDirectionSchema = z.enum(METRIC_DIRECTIONS);
export const planningEngineModeSchema = z.enum(PLANNING_ENGINE_MODES);
export const milestoneStatusSchema = z.enum(MILESTONE_STATUSES);
export const paceStatusSchema = z.enum(PACE_STATUSES);

export const selectedMonthsSchema = z
  .array(z.number().int().min(1).max(12))
  .min(1, { error: 'Kamida 1 ta oy tanlanishi kerak' })
  .max(12, { error: 'Ko‘pi bilan 12 ta oy tanlanishi mumkin' })
  .refine((months) => new Set(months).size === months.length, {
    error: 'Tanlangan oylar takrorlanmasligi kerak',
  });

export const planningConfigMilestoneInputSchema = z
  .object({
    title: z.string().trim().min(1).max(140),
    target_date: isoDateSchema.nullable().optional(),
    target_value: decimalNumberSchema.nullable().optional(),
  })
  .strict();

export const planningConfigTaskInputSchema = z
  .object({
    title: z.string().trim().min(1).max(160),
    due_date: isoDateSchema.nullable().optional(),
    target_amount: positiveDecimalSchema.nullable().optional(),
  })
  .strict();

export const planningConfigSchema = z
  .object({
    cadence: z.enum(['daily', 'weekly']).optional(),
    days_per_week: weeklyTargetCountSchema.optional(),
    preferred_weekdays: scheduledWeekdaysSchema.optional(),
    review_weekday: weekdaySchema.optional(),
    tolerance: nonNegativeDecimalSchema.optional(),
    session_target: positiveDecimalSchema.optional(),
    initial_milestones: z.array(planningConfigMilestoneInputSchema).max(20).optional(),
    initial_tasks: z.array(planningConfigTaskInputSchema).max(50).optional(),
    horizon: goalHorizonSchema.optional(),
    selected_months: selectedMonthsSchema.optional(),
    template_id: z.string().trim().min(1).max(64).optional(),
    visual_theme: goalVisualThemeSchema.optional(),
    quick_step: positiveDecimalSchema.optional(),
    daily_target: positiveDecimalSchema.optional(),
    prayer_city: z.string().trim().min(1).max(64).optional(),
  })
  .strict()
  .superRefine((config, ctx) => {
    if (
      config.days_per_week !== undefined &&
      config.preferred_weekdays !== undefined &&
      config.preferred_weekdays.length !== config.days_per_week
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['preferred_weekdays'],
        message: 'preferred_weekdays soni days_per_week qiymatiga teng bo‘lishi kerak',
      });
    }
  });

const createGoalBaseSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, { error: 'Maqsad nomi bo‘sh bo‘lmasligi kerak' })
      .max(120, { error: 'Maqsad nomi 120 belgidan oshmasligi kerak' }),
    description: nullableTrimmedTextSchema(
      1000,
      'Tavsif 1000 belgidan oshmasligi kerak',
    ).default(null),
    goal_type: goalTypeSchema,
    metric_mode: metricModeSchema,
    metric_direction: metricDirectionSchema,
    unit: z
      .string()
      .trim()
      .min(1, { error: 'O‘lchov birligi bo‘sh bo‘lmasligi kerak' })
      .max(32, { error: 'O‘lchov birligi 32 belgidan oshmasligi kerak' }),
    start_value: decimalNumberSchema,
    target_value: decimalNumberSchema,
    start_date: isoDateSchema,
    deadline_date: isoDateSchema,
    priority: goalPrioritySchema.default('medium'),
    planning_mode: planningEngineModeSchema.default('rule-based'),
    auto_plan: z.boolean().default(true),
    planning_config: planningConfigSchema.optional(),
    custom_plan: customPlanSchema.optional(),
  })
  .strict();

export const createGoalSchema = createGoalBaseSchema.superRefine((data, ctx) => {
  if (data.deadline_date < data.start_date) {
    ctx.addIssue({
      code: 'custom',
      path: ['deadline_date'],
      message: 'deadline_date start_date dan oldin bo‘lishi mumkin emas',
    });
  }

  if (data.metric_direction === 'maintain' && data.metric_mode !== 'measurement') {
    ctx.addIssue({
      code: 'custom',
      path: ['metric_direction'],
      message: 'maintain yo‘nalishi faqat measurement rejimi bilan ishlaydi',
    });
  }

  if (data.metric_direction === 'increase' && data.target_value <= data.start_value) {
    ctx.addIssue({
      code: 'custom',
      path: ['target_value'],
      message: 'increase yo‘nalishida target_value start_value dan katta bo‘lishi kerak',
    });
  }

  if (data.metric_direction === 'decrease' && data.target_value >= data.start_value) {
    ctx.addIssue({
      code: 'custom',
      path: ['target_value'],
      message: 'decrease yo‘nalishida target_value start_value dan kichik bo‘lishi kerak',
    });
  }

  if (data.metric_mode === 'habit') {
    if (data.start_value !== 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['start_value'],
        message: 'habit rejimida start_value 0 bo‘lishi shart',
      });
    }

    if (data.target_value < 1 || !Number.isInteger(data.target_value)) {
      ctx.addIssue({
        code: 'custom',
        path: ['target_value'],
        message: 'habit rejimida target_value 1 dan katta yoki teng butun son bo‘lishi kerak',
      });
    }

    if (data.metric_direction !== 'increase') {
      ctx.addIssue({
        code: 'custom',
        path: ['metric_direction'],
        message: 'habit rejimida metric_direction increase bo‘lishi shart',
      });
    }
  }

  switch (data.goal_type) {
    case 'savings': {
      if (data.metric_mode !== 'cumulative') {
        ctx.addIssue({
          code: 'custom',
          path: ['metric_mode'],
          message: 'savings maqsadi cumulative rejimida bo‘lishi kerak',
        });
      }
      if (data.start_value < 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['start_value'],
          message: 'savings maqsadida start_value manfiy bo‘lmasligi kerak',
        });
      }
      if (data.target_value < 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['target_value'],
          message: 'savings maqsadida target_value manfiy bo‘lmasligi kerak',
        });
      }
      break;
    }

    case 'reading': {
      if (data.metric_mode !== 'cumulative') {
        ctx.addIssue({
          code: 'custom',
          path: ['metric_mode'],
          message: 'reading maqsadi cumulative rejimida bo‘lishi kerak',
        });
      }
      if (data.metric_direction !== 'increase') {
        ctx.addIssue({
          code: 'custom',
          path: ['metric_direction'],
          message: 'reading maqsadida metric_direction increase bo‘lishi kerak',
        });
      }
      if (data.start_value < 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['start_value'],
          message: 'reading maqsadida start_value manfiy bo‘lmasligi kerak',
        });
      }
      break;
    }

    case 'weight': {
      if (data.metric_mode !== 'measurement') {
        ctx.addIssue({
          code: 'custom',
          path: ['metric_mode'],
          message: 'weight maqsadi measurement rejimida bo‘lishi kerak',
        });
      }
      const normalizedUnit = data.unit.toLowerCase();
      if (!WEIGHT_UNITS.includes(normalizedUnit as (typeof WEIGHT_UNITS)[number])) {
        ctx.addIssue({
          code: 'custom',
          path: ['unit'],
          message: 'weight maqsadi uchun unit kg yoki lb bo‘lishi kerak',
        });
      } else {
        const limits = WEIGHT_LIMITS[normalizedUnit as (typeof WEIGHT_UNITS)[number]];
        if (data.start_value < limits.min || data.start_value > limits.max) {
          ctx.addIssue({
            code: 'custom',
            path: ['start_value'],
            message: `weight start_value ${limits.min}–${limits.max} ${normalizedUnit} oralig‘ida bo‘lishi kerak`,
          });
        }
        if (data.target_value < limits.min || data.target_value > limits.max) {
          ctx.addIssue({
            code: 'custom',
            path: ['target_value'],
            message: `weight target_value ${limits.min}–${limits.max} ${normalizedUnit} oralig‘ida bo‘lishi kerak`,
          });
        }
      }
      break;
    }

    case 'language': {
      if (data.metric_mode !== 'cumulative' && data.metric_mode !== 'habit') {
        ctx.addIssue({
          code: 'custom',
          path: ['metric_mode'],
          message: 'language maqsadi cumulative yoki habit rejimida bo‘lishi kerak',
        });
      }
      if (data.metric_direction !== 'increase') {
        ctx.addIssue({
          code: 'custom',
          path: ['metric_direction'],
          message: 'language maqsadida metric_direction increase bo‘lishi kerak',
        });
      }
      if (data.start_value < 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['start_value'],
          message: 'language maqsadida start_value manfiy bo‘lmasligi kerak',
        });
      }
      break;
    }

    case 'running': {
      if (data.metric_mode !== 'cumulative' && data.metric_mode !== 'measurement') {
        ctx.addIssue({
          code: 'custom',
          path: ['metric_mode'],
          message: 'running maqsadi cumulative yoki measurement rejimida bo‘lishi kerak',
        });
      }
      if (data.metric_direction !== 'increase') {
        ctx.addIssue({
          code: 'custom',
          path: ['metric_direction'],
          message: 'running maqsadida metric_direction increase bo‘lishi kerak',
        });
      }
      if (data.start_value < 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['start_value'],
          message: 'running maqsadida start_value manfiy bo‘lmasligi kerak',
        });
      }
      break;
    }

    case 'business': {
      if (data.metric_mode !== 'cumulative') {
        ctx.addIssue({
          code: 'custom',
          path: ['metric_mode'],
          message: 'business maqsadi cumulative rejimida bo‘lishi kerak',
        });
      }
      if (data.start_value < 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['start_value'],
          message: 'business maqsadida start_value manfiy bo‘lmasligi kerak',
        });
      }
      if (data.target_value < 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['target_value'],
          message: 'business maqsadida target_value manfiy bo‘lmasligi kerak',
        });
      }
      break;
    }

    case 'custom': {
      // Custom supports cumulative, measurement, and habit with global direction/value rules.
      break;
    }
  }
}).transform((data) =>
  data.goal_type === 'weight' ? { ...data, unit: data.unit.toLowerCase() } : data,
);

export const updateGoalSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    description: nullableTrimmedTextSchema(
      1000,
      'Tavsif 1000 belgidan oshmasligi kerak',
    ).optional(),
    priority: goalPrioritySchema.optional(),
    status: z.enum(['active', 'paused', 'completed']).optional(),
    target_value: decimalNumberSchema.optional(),
    deadline_date: isoDateSchema.optional(),
    planning_config: planningConfigSchema.optional(),
    recalculate_plan: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    error: 'Yangilash uchun kamida bitta maydon yuborilishi kerak',
  });

const listGoalsLimitSchema = z
  .union([
    z.number().int().min(1).max(50),
    z
      .string()
      .regex(/^\d+$/, { error: 'limit 1 dan 50 gacha butun son bo‘lishi kerak' })
      .transform((value) => Number(value))
      .pipe(z.number().int().min(1).max(50)),
  ])
  .default(20);

export const listGoalsQuerySchema = z
  .object({
    status: goalStatusSchema.optional(),
    goal_type: goalTypeSchema.optional(),
    priority: goalPrioritySchema.optional(),
    limit: listGoalsLimitSchema,
    cursor: z.string().min(1).max(256).optional(),
  })
  .strict();

export const goalSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  title: z.string().min(1).max(120),
  description: z.string().nullable(),
  goal_type: goalTypeSchema,
  metric_mode: metricModeSchema,
  metric_direction: metricDirectionSchema,
  status: goalStatusSchema,
  priority: goalPrioritySchema,
  unit: z.string().min(1).max(32),
  start_value: decimalNumberSchema,
  target_value: decimalNumberSchema,
  current_value: decimalNumberSchema,
  start_date: isoDateSchema,
  deadline_date: isoDateSchema,
  planning_mode: planningEngineModeSchema,
  planning_config: planningConfigSchema,
  completed_at: isoDateTimeSchema.nullable(),
  deleted_at: isoDateTimeSchema.nullable(),
  created_at: isoDateTimeSchema,
  updated_at: isoDateTimeSchema,
});

export const createMilestoneSchema = z
  .object({
    goal_id: uuidSchema,
    title: z
      .string()
      .trim()
      .min(1, { error: 'Bosqich nomi bo‘sh bo‘lmasligi kerak' })
      .max(140, { error: 'Bosqich nomi 140 belgidan oshmasligi kerak' }),
    sort_order: z.number().int().min(0).max(32767).default(0),
    target_value: decimalNumberSchema.nullable().default(null),
    target_date: isoDateSchema.nullable().default(null),
  })
  .strict();

export const updateMilestoneSchema = z
  .object({
    title: z.string().trim().min(1).max(140).optional(),
    sort_order: z.number().int().min(0).max(32767).optional(),
    target_value: decimalNumberSchema.nullable().optional(),
    target_date: isoDateSchema.nullable().optional(),
    status: milestoneStatusSchema.optional(),
  })
  .strict()
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    error: 'Yangilash uchun kamida bitta maydon yuborilishi kerak',
  });

export const milestoneSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  goal_id: uuidSchema,
  title: z.string().min(1).max(140),
  sort_order: z.number().int().min(0),
  target_value: decimalNumberSchema.nullable(),
  target_date: isoDateSchema.nullable(),
  status: milestoneStatusSchema,
  completed_at: isoDateTimeSchema.nullable(),
  created_at: isoDateTimeSchema,
  updated_at: isoDateTimeSchema,
});
