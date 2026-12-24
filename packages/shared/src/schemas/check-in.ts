import { z } from 'zod';
import { CHECK_IN_STATUSES } from '../constants/index.js';
import { metricModeSchema } from './goal.js';
import {
  decimalNumberSchema,
  isoDateSchema,
  isoDateTimeSchema,
  nullableTrimmedTextSchema,
  positiveDecimalSchema,
  uuidSchema,
} from './primitives.js';

export const checkInStatusSchema = z.enum(CHECK_IN_STATUSES);

const checkInPayloadShape = {
  task_id: uuidSchema.nullable().default(null),
  status: checkInStatusSchema,
  value_delta: positiveDecimalSchema.nullable().default(null),
  recorded_value: decimalNumberSchema.nullable().default(null),
  note: nullableTrimmedTextSchema(300, 'Izoh 300 belgidan oshmasligi kerak').default(null),
  occurred_on: isoDateSchema,
  idempotency_key: uuidSchema,
};

function refineClientCheckInInvariants(
  data: {
    status: (typeof CHECK_IN_STATUSES)[number];
    value_delta: number | null;
    recorded_value: number | null;
  },
  ctx: z.RefinementCtx,
) {
  if (data.value_delta !== null && data.recorded_value !== null) {
    ctx.addIssue({
      code: 'custom',
      path: ['recorded_value'],
      message: 'value_delta va recorded_value bir vaqtda yuborilishi mumkin emas',
    });
  }

  if (data.status === 'skipped') {
    if (data.value_delta !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['value_delta'],
        message: 'skipped holatida value_delta null bo‘lishi shart',
      });
    }
    if (data.recorded_value !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['recorded_value'],
        message: 'skipped holatida recorded_value null bo‘lishi shart',
      });
    }
  }

  if (data.status === 'partial' && data.recorded_value !== null) {
    ctx.addIssue({
      code: 'custom',
      path: ['status'],
      message: 'measurement (recorded_value) uchun partial holati ruxsat etilmaydi',
    });
  }
}

function refineResolvedCheckInMode(
  data: {
    entry_type: 'cumulative' | 'measurement' | 'habit';
    status: (typeof CHECK_IN_STATUSES)[number];
    value_delta: number | null;
    recorded_value: number | null;
  },
  ctx: z.RefinementCtx,
) {
  switch (data.entry_type) {
    case 'cumulative': {
      if (data.recorded_value !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['recorded_value'],
          message: 'cumulative rejimida recorded_value null bo‘lishi shart',
        });
      }

      if (data.status === 'done' || data.status === 'partial') {
        if (data.value_delta === null || data.value_delta <= 0) {
          ctx.addIssue({
            code: 'custom',
            path: ['value_delta'],
            message: 'cumulative done/partial holatida value_delta > 0 bo‘lishi shart',
          });
        }
      } else if (data.value_delta !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['value_delta'],
          message: 'skipped holatida value_delta null bo‘lishi shart',
        });
      }
      break;
    }

    case 'measurement': {
      if (data.value_delta !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['value_delta'],
          message: 'measurement rejimida value_delta null bo‘lishi shart',
        });
      }

      if (data.status === 'partial') {
        ctx.addIssue({
          code: 'custom',
          path: ['status'],
          message: 'measurement rejimida partial holati ruxsat etilmaydi',
        });
      } else if (data.status === 'done') {
        if (data.recorded_value === null) {
          ctx.addIssue({
            code: 'custom',
            path: ['recorded_value'],
            message: 'measurement done holatida recorded_value majburiy',
          });
        }
      } else if (data.recorded_value !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['recorded_value'],
          message: 'skipped holatida recorded_value null bo‘lishi shart',
        });
      }
      break;
    }

    case 'habit': {
      if (data.value_delta !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['value_delta'],
          message: 'habit rejimida value_delta null bo‘lishi shart',
        });
      }
      if (data.recorded_value !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['recorded_value'],
          message: 'habit rejimida recorded_value null bo‘lishi shart',
        });
      }
      break;
    }
  }
}

/**
 * Client tomonidan yuboriladigan check-in so'rovi sxemasi.
 * entry_type bu yerda qabul qilinmaydi — server uni goal/task konfiguratsiyasidan aniqlaydi.
 */
export const createCheckInRequestSchema = z
  .object(checkInPayloadShape)
  .strict()
  .superRefine(refineClientCheckInInvariants);

/**
 * Server goal/task dan entry_type ni aniqlagandan keyin tekshiriladigan to'liq check-in sxemasi.
 */
export const resolvedCheckInInputSchema = z
  .object({
    ...checkInPayloadShape,
    entry_type: metricModeSchema,
  })
  .strict()
  .superRefine((data, ctx) => {
    refineClientCheckInInvariants(data, ctx);
    refineResolvedCheckInMode(data, ctx);
  });

/**
 * Ma'lum server-aniqlagan entry_type uchun check-in so'rovini tekshiruvchi sxema fabrikasi.
 */
export function createModeScopedCheckInSchema(entryType: 'cumulative' | 'measurement' | 'habit') {
  return createCheckInRequestSchema.superRefine((data, ctx) => {
    refineResolvedCheckInMode({ ...data, entry_type: entryType }, ctx);
  });
}

export const updateCheckInRequestSchema = z
  .object({
    status: checkInStatusSchema.optional(),
    value_delta: positiveDecimalSchema.nullable().optional(),
    recorded_value: decimalNumberSchema.nullable().optional(),
    note: nullableTrimmedTextSchema(300, 'Izoh 300 belgidan oshmasligi kerak').optional(),
    occurred_on: isoDateSchema.optional(),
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
      data.value_delta !== undefined &&
      data.value_delta !== null &&
      data.recorded_value !== undefined &&
      data.recorded_value !== null
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['recorded_value'],
        message: 'value_delta va recorded_value bir vaqtda yuborilishi mumkin emas',
      });
    }

    if (data.status === 'skipped') {
      if (data.value_delta !== undefined && data.value_delta !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['value_delta'],
          message: 'skipped holatida value_delta null bo‘lishi shart',
        });
      }
      if (data.recorded_value !== undefined && data.recorded_value !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['recorded_value'],
          message: 'skipped holatida recorded_value null bo‘lishi shart',
        });
      }
    }

    if (
      data.status === 'partial' &&
      data.recorded_value !== undefined &&
      data.recorded_value !== null
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['status'],
        message: 'measurement (recorded_value) uchun partial holati ruxsat etilmaydi',
      });
    }
  });

export const checkInSchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  goal_id: uuidSchema,
  task_id: uuidSchema.nullable(),
  task_title_snapshot: z.string().max(160).nullable(),
  entry_type: metricModeSchema,
  occurred_on: isoDateSchema,
  status: checkInStatusSchema,
  value_delta: positiveDecimalSchema.nullable(),
  recorded_value: decimalNumberSchema.nullable(),
  note: z.string().max(300).nullable(),
  idempotency_key: uuidSchema,
  voided_at: isoDateTimeSchema.nullable(),
  created_at: isoDateTimeSchema,
  updated_at: isoDateTimeSchema,
});
