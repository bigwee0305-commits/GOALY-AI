import { describe, expect, it } from 'vitest';
import { MAX_NUMERIC_VALUE } from '../constants/index.js';
import {
  decimalNumberSchema,
  ianaTimeZoneSchema,
  isoDateSchema,
  localTimeSchema,
  positiveDecimalSchema,
  scheduledWeekdaysSchema,
  uuidSchema,
  weeklyTargetCountSchema,
} from './primitives.js';

describe('primitive schemas', () => {
  describe('decimalNumberSchema & positiveDecimalSchema', () => {
    it('accepts valid finite numbers with up to 2 decimal places including float edge values', () => {
      for (const value of [0, -0, 1, 19.99, 1.13, -12.34, 0.01, MAX_NUMERIC_VALUE, -MAX_NUMERIC_VALUE]) {
        expect(decimalNumberSchema.safeParse(value).success).toBe(true);
      }
      expect(positiveDecimalSchema.safeParse(0.01).success).toBe(true);
      expect(positiveDecimalSchema.safeParse(19.99).success).toBe(true);
    });

    it('rejects non-finite numbers, more than 2 decimal places, and out-of-range values', () => {
      for (const value of [
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
        0.001,
        1.005,
        19.999,
        1e-7,
        MAX_NUMERIC_VALUE + 1,
        -(MAX_NUMERIC_VALUE + 1),
      ]) {
        expect(decimalNumberSchema.safeParse(value).success).toBe(false);
      }
      expect(positiveDecimalSchema.safeParse(0).success).toBe(false);
      expect(positiveDecimalSchema.safeParse(-1).success).toBe(false);
    });
  });

  describe('isoDateSchema', () => {
    it('accepts valid Gregorian YYYY-MM-DD dates including leap years', () => {
      for (const date of ['2024-02-29', '2026-12-24', '2028-02-29', '2026-01-01', '2026-12-31']) {
        expect(isoDateSchema.safeParse(date).success).toBe(true);
      }
    });

    it('rejects invalid calendar dates and wrong formats', () => {
      for (const date of [
        '2026-02-29',
        '2026-02-30',
        '2026-04-31',
        '2026-13-01',
        '2026-00-10',
        '2026-1-5',
        '24-12-2026',
        '2026-12-24T00:00:00Z',
        '',
      ]) {
        expect(isoDateSchema.safeParse(date).success).toBe(false);
      }
    });
  });

  describe('ianaTimeZoneSchema', () => {
    it('accepts valid IANA timezones', () => {
      for (const tz of [
        'Asia/Tashkent',
        'Asia/Samarkand',
        'Europe/London',
        'America/New_York',
        'America/Argentina/Buenos_Aires',
        'UTC',
        'Etc/UTC',
      ]) {
        expect(ianaTimeZoneSchema.safeParse(tz).success).toBe(true);
      }
    });

    it('rejects invalid timezones, fixed offsets, abbreviations, and untrimmed strings', () => {
      for (const tz of [
        '',
        'Tashkent',
        'UTC+5',
        'GMT+05:00',
        'Etc/GMT+5',
        'Etc/GMT-5',
        'Etc/GMT0',
        '+05:00',
        '-03:00',
        'EST',
        'Mars/Olympus',
        ' Asia/Tashkent',
        'Asia/Tashkent ',
      ]) {
        expect(ianaTimeZoneSchema.safeParse(tz).success).toBe(false);
      }
    });
  });

  describe('localTimeSchema, uuidSchema, weekdays, and weeklyTargetCount', () => {
    it('validates HH:MM local time boundaries', () => {
      expect(localTimeSchema.safeParse('00:00').success).toBe(true);
      expect(localTimeSchema.safeParse('09:30').success).toBe(true);
      expect(localTimeSchema.safeParse('23:59').success).toBe(true);
      expect(localTimeSchema.safeParse('24:00').success).toBe(false);
      expect(localTimeSchema.safeParse('9:00').success).toBe(false);
      expect(localTimeSchema.safeParse('12:60').success).toBe(false);
    });

    it('validates UUID format strictly and rejects nil/max sentinel UUIDs', () => {
      expect(uuidSchema.safeParse('550e8400-e29b-41d4-a716-446655440000').success).toBe(true);
      expect(uuidSchema.safeParse('00000000-0000-0000-0000-000000000000').success).toBe(false);
      expect(uuidSchema.safeParse('ffffffff-ffff-ffff-ffff-ffffffffffff').success).toBe(false);
      expect(uuidSchema.safeParse('not-a-uuid').success).toBe(false);
      expect(uuidSchema.safeParse('').success).toBe(false);
    });

    it('validates scheduled weekdays and weekly target counts', () => {
      expect(scheduledWeekdaysSchema.safeParse([1, 3, 5]).success).toBe(true);
      expect(scheduledWeekdaysSchema.safeParse([1, 2, 3, 4, 5, 6, 7]).success).toBe(true);
      expect(scheduledWeekdaysSchema.safeParse([]).success).toBe(false);
      expect(scheduledWeekdaysSchema.safeParse([0, 1]).success).toBe(false);
      expect(scheduledWeekdaysSchema.safeParse([1, 8]).success).toBe(false);
      expect(scheduledWeekdaysSchema.safeParse([1, 1]).success).toBe(false);
      expect(scheduledWeekdaysSchema.safeParse([1.5]).success).toBe(false);

      expect(weeklyTargetCountSchema.safeParse(1).success).toBe(true);
      expect(weeklyTargetCountSchema.safeParse(7).success).toBe(true);
      expect(weeklyTargetCountSchema.safeParse(0).success).toBe(false);
      expect(weeklyTargetCountSchema.safeParse(8).success).toBe(false);
      expect(weeklyTargetCountSchema.safeParse(2.5).success).toBe(false);
    });
  });
});
