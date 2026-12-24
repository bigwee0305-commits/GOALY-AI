import { z } from 'zod';
import { MAX_NUMERIC_VALUE } from '../constants/index.js';

const STRICT_UUID_REGEX =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const LOCAL_TIME_REGEX = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const DECIMAL_TWO_PLACES_REGEX = /^-?\d+(\.\d{1,2})?$/;
const FIXED_OFFSET_TZ_REGEX = /^([+-]\d{2}(:?\d{2})?|(Etc\/)?(UTC|GMT)[+-].*|Etc\/GMT0?)$/i;

export function hasAtMostTwoDecimals(value: number): boolean {
  if (!Number.isFinite(value)) {
    return false;
  }

  if (Math.abs(value) > MAX_NUMERIC_VALUE) {
    return false;
  }

  const normalized = Object.is(value, -0) ? 0 : value;
  return DECIMAL_TWO_PLACES_REGEX.test(String(normalized));
}

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_REGEX.test(value)) {
    return false;
  }

  const parts = value.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return (
    utcDate.getUTCFullYear() === year &&
    utcDate.getUTCMonth() === month - 1 &&
    utcDate.getUTCDate() === day
  );
}

export function isValidIanaTimeZone(value: string): boolean {
  if (value.length === 0 || value.length > 64 || value.trim() !== value) {
    return false;
  }

  if (FIXED_OFFSET_TZ_REGEX.test(value)) {
    return false;
  }

  if (value !== 'UTC' && value !== 'Etc/UTC' && !value.includes('/')) {
    return false;
  }

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const uuidSchema = z
  .string({ error: 'Haqiqiy UUID formati talab qilinadi' })
  .regex(STRICT_UUID_REGEX, { error: 'Haqiqiy UUID formati talab qilinadi' });

export function nullableTrimmedTextSchema(max: number, maxError?: string) {
  return z
    .string()
    .trim()
    .max(max, maxError ? { error: maxError } : undefined)
    .transform((value) => (value.length === 0 ? null : value))
    .nullable();
}

export const isoDateSchema = z
  .string()
  .refine(isValidIsoDate, {
    error: 'Sana YYYY-MM-DD formatida haqiqiy kalendar sanasi bo‘lishi kerak',
  });

export const isoDateTimeSchema = z.iso.datetime({
  error: 'Haqiqiy ISO-8601 UTC vaqt formati talab qilinadi',
});

export const localTimeSchema = z
  .string()
  .regex(LOCAL_TIME_REGEX, { error: 'Vaqt HH:MM (00:00–23:59) formatida bo‘lishi kerak' });

export const ianaTimeZoneSchema = z
  .string()
  .min(1, { error: 'Vaqt zonasi bo‘sh bo‘lmasligi kerak' })
  .max(64, { error: 'Vaqt zonasi uzunligi 64 belgidan oshmasligi kerak' })
  .refine(isValidIanaTimeZone, { error: 'Haqiqiy IANA vaqt zonasi talab qilinadi' });

export const decimalNumberSchema = z
  .number({ error: 'Son qiymat talab qilinadi' })
  .finite({ error: 'Qiymat chekli (finite) son bo‘lishi kerak' })
  .min(-MAX_NUMERIC_VALUE, { error: `Qiymat -${MAX_NUMERIC_VALUE} dan kichik bo‘lmasligi kerak` })
  .max(MAX_NUMERIC_VALUE, { error: `Qiymat ${MAX_NUMERIC_VALUE} dan katta bo‘lmasligi kerak` })
  .refine(hasAtMostTwoDecimals, {
    error: 'Qiymat maksimal 2 ta kasr xonasiga ega bo‘lishi kerak',
  })
  .transform((value) => (Object.is(value, -0) ? 0 : value));

export const nonNegativeDecimalSchema = decimalNumberSchema.refine((value) => value >= 0, {
  error: 'Qiymat manfiy bo‘lmasligi kerak',
});

export const positiveDecimalSchema = decimalNumberSchema.refine((value) => value > 0, {
  error: 'Qiymat 0 dan katta bo‘lishi kerak',
});

export const weekdaySchema = z
  .number({ error: 'Hafta kuni butun son bo‘lishi kerak' })
  .int({ error: 'Hafta kuni butun son bo‘lishi kerak' })
  .min(1, { error: 'Hafta kuni 1 dan 7 gacha bo‘lishi kerak' })
  .max(7, { error: 'Hafta kuni 1 dan 7 gacha bo‘lishi kerak' });

export const scheduledWeekdaysSchema = z
  .array(weekdaySchema)
  .min(1, { error: 'Kamida 1 ta hafta kuni tanlanishi kerak' })
  .max(7, { error: 'Hafta kunlari 7 tadan oshmasligi kerak' })
  .refine((days) => new Set(days).size === days.length, {
    error: 'Hafta kunlari takrorlanmasligi kerak',
  });

export const weeklyTargetCountSchema = z
  .number({ error: 'Haftalik maqsad soni butun son bo‘lishi kerak' })
  .int({ error: 'Haftalik maqsad soni butun son bo‘lishi kerak' })
  .min(1, { error: 'Haftalik maqsad soni 1 dan 7 gacha bo‘lishi kerak' })
  .max(7, { error: 'Haftalik maqsad soni 1 dan 7 gacha bo‘lishi kerak' });
