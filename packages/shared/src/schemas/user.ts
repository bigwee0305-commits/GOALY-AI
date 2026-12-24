import { z } from 'zod';
import {
  ianaTimeZoneSchema,
  isoDateTimeSchema,
  localTimeSchema,
  uuidSchema,
  weekdaySchema,
} from './primitives.js';

const LANGUAGE_CODE_REGEX = /^[a-z]{2}(-[A-Za-z0-9]{2,4})?$/;
const TELEGRAM_USERNAME_REGEX = /^[A-Za-z0-9_]{3,64}$/;

export const languageCodeSchema = z
  .string()
  .trim()
  .min(2, { error: 'Til kodi kamida 2 belgidan iborat bo‘lishi kerak' })
  .max(10, { error: 'Til kodi 10 belgidan oshmasligi kerak' })
  .regex(LANGUAGE_CODE_REGEX, { error: 'Til kodi noto‘g‘ri formatda (masalan: uz, ru, en)' });

export const telegramUsernameSchema = z
  .string()
  .trim()
  .regex(TELEGRAM_USERNAME_REGEX, {
    error: 'Telegram username 3–64 ta harf, raqam yoki _ belgisidan iborat bo‘lishi kerak',
  });

export const userPublicSchema = z.object({
  id: uuidSchema,
  telegram_id: z.number().int().positive(),
  first_name: z.string().trim().min(1).max(128),
  username: telegramUsernameSchema.nullable(),
  language_code: languageCodeSchema,
  timezone: ianaTimeZoneSchema,
  reminder_enabled: z.boolean(),
  reminder_time_local: localTimeSchema,
  weekly_summary_enabled: z.boolean(),
  weekly_summary_weekday: weekdaySchema,
  created_at: isoDateTimeSchema,
  updated_at: isoDateTimeSchema,
});

export const telegramAuthRequestSchema = z
  .object({
    init_data: z
      .string()
      .min(1, { error: 'Telegram init_data majburiy' })
      .max(4096, { error: 'Telegram init_data uzunligi ruxsat etilgan chegaradan oshdi' }),
    timezone: ianaTimeZoneSchema.optional(),
  })
  .strict();

export const updateUserSettingsSchema = z
  .object({
    language_code: languageCodeSchema.optional(),
    timezone: ianaTimeZoneSchema.optional(),
    reminder_enabled: z.boolean().optional(),
    reminder_time_local: localTimeSchema.optional(),
    weekly_summary_enabled: z.boolean().optional(),
    weekly_summary_weekday: weekdaySchema.optional(),
  })
  .strict()
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    error: 'Yangilash uchun kamida bitta maydon yuborilishi kerak',
  });
