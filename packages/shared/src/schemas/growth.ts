import { z } from 'zod';
import { positiveDecimalSchema, uuidSchema } from './primitives.js';

const PIN_REGEX = /^\d{4}$/;
const INVITE_CODE_REGEX = /^[A-Za-z0-9]{4,16}$/;

export const diaryPinSchema = z
  .string()
  .trim()
  .regex(PIN_REGEX, { error: 'PIN-kod aniq 4 ta raqamdan iborat bo‘lishi kerak' });

export const setDiaryPinSchema = z
  .object({
    pin: diaryPinSchema,
    current_pin: diaryPinSchema.optional(),
  })
  .strict();

export const verifyDiaryPinSchema = z
  .object({
    pin: diaryPinSchema,
  })
  .strict();

export const removeDiaryPinSchema = z
  .object({
    current_pin: diaryPinSchema,
  })
  .strict();

export const inviteCodeSchema = z
  .string()
  .trim()
  .regex(INVITE_CODE_REGEX, { error: 'Taklif kodi 4–16 ta harf va raqamdan iborat bo‘lishi kerak' })
  .transform((value) => value.toUpperCase());

export const createChallengeSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, { error: 'Challenge nomi kamida 2 belgidan iborat bo‘lishi kerak' })
      .max(100, { error: 'Challenge nomi 100 belgidan oshmasligi kerak' }),
    target_days: z
      .number()
      .int({ error: 'Kunlar soni butun son bo‘lishi kerak' })
      .min(3, { error: 'Kamida 3 kun bo‘lishi kerak' })
      .max(365, { error: 'Ko‘pi bilan 365 kun bo‘lishi mumkin' })
      .optional()
      .default(21),
    unit: z.string().trim().min(1).max(24).optional().default('kun'),
    daily_target: positiveDecimalSchema.optional().default(1),
  })
  .strict();

export const joinChallengeSchema = z
  .object({
    code: inviteCodeSchema,
  })
  .strict();

export const nudgeChallengeSchema = z
  .object({
    target_user_id: uuidSchema,
  })
  .strict();

export const claimReferralSchema = z
  .object({
    code: inviteCodeSchema,
  })
  .strict();

export const PRO_PLAN_IDS = ['pro_monthly', 'pro_yearly'] as const;
export const proPlanIdSchema = z.enum(PRO_PLAN_IDS);

export const createStarsInvoiceSchema = z
  .object({
    plan_id: proPlanIdSchema,
  })
  .strict();
