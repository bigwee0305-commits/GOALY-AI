import { describe, expect, it } from 'vitest';
import { MAX_NUMERIC_VALUE, MAX_SCALED_VALUE } from '../../tgcloud/lib/constants.js';
import {
  fromScaledInt,
  hasAtMostTwoDecimals,
  isValidIanaTimeZone,
  isValidIsoDate,
  isValidLanguageCode,
  isValidLocalTime,
  isValidUtcIsoTimestamp,
  isValidUuid,
  nowUtcIso,
  toScaledInt,
  validateCheckInForMode,
  validateCreateCheckInRequest,
  validateCreateGoal,
  validateCreateTask,
  validateDecimalNumber,
  validateListGoalsQuery,
  validateScheduledWeekdays,
  validateStatsOverviewQuery,
  validateString,
  validateTelegramId,
  validateTodayTasksQuery,
  validateUpdateCheckInRequest,
  validateUpdateGoal,
  validateUpdateTask,
  validateUpdateUserSettings,
  validateUuid,
  validateWeeklyTargetCount,
} from '../../tgcloud/lib/validation.js';

const VALID_UUID = '550e8400-e29b-41d4-a716-446655440000';
const IDEMP_UUID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

describe('tgcloud/lib/validation.js helpers', () => {
  it('converts scaled x100 integers accurately and enforces MAX_SCALED_VALUE safe bounds', () => {
    expect(toScaledInt(0)).toBe(0);
    expect(toScaledInt(-0)).toBe(0);
    expect(toScaledInt(19.99)).toBe(1999);
    expect(toScaledInt(1.13)).toBe(113);
    expect(toScaledInt(MAX_NUMERIC_VALUE)).toBe(MAX_SCALED_VALUE);
    expect(toScaledInt(-MAX_NUMERIC_VALUE)).toBe(-MAX_SCALED_VALUE);
    expect(fromScaledInt(1999)).toBe(19.99);
    expect(fromScaledInt(113)).toBe(1.13);
    expect(fromScaledInt(MAX_SCALED_VALUE)).toBe(MAX_NUMERIC_VALUE);
    expect(fromScaledInt(-MAX_SCALED_VALUE)).toBe(-MAX_NUMERIC_VALUE);

    expect(() => toScaledInt(1.005)).toThrow(TypeError);
    expect(() => toScaledInt(Number.NaN)).toThrow(TypeError);
    expect(() => toScaledInt(MAX_NUMERIC_VALUE + 1)).toThrow(TypeError);
    expect(() => fromScaledInt(1.5)).toThrow(TypeError);
    expect(() => fromScaledInt(MAX_SCALED_VALUE + 1)).toThrow(TypeError);
    expect(() => fromScaledInt(-(MAX_SCALED_VALUE + 1))).toThrow(TypeError);
    expect(() => fromScaledInt(Number.MAX_SAFE_INTEGER + 1)).toThrow(TypeError);
  });

  it('produces and validates canonical 24-char UTC ISO-8601 timestamps via nowUtcIso()', () => {
    const current = nowUtcIso();
    expect(current).toHaveLength(24);
    expect(isValidUtcIsoTimestamp(current)).toBe(true);

    const fixed = nowUtcIso(new Date('2024-02-29T23:59:59.999Z'));
    expect(fixed).toBe('2024-02-29T23:59:59.999Z');
    expect(isValidUtcIsoTimestamp(fixed)).toBe(true);

    expect(() => nowUtcIso(new Date('invalid'))).toThrow(TypeError);
    expect(() => nowUtcIso('2026-12-24T09:00:00.000Z' as unknown as Date)).toThrow(TypeError);

    for (const badTs of [
      '2026-12-24T09:00:00Z',
      '2026-12-24T09:00:00.000+05:00',
      '2026-12-24T24:00:00.000Z',
      '2026-12-24T12:60:00.000Z',
      '2026-12-24T12:00:60.000Z',
      '2026-02-29T12:00:00.000Z',
      '2026-12-24 12:00:00.000Z',
      '',
    ]) {
      expect(isValidUtcIsoTimestamp(badTs)).toBe(false);
    }
  });

  it('rejects nil/max UUIDs, POSIX-inverted Etc/GMT timezones, and empty language/timezone strings', () => {
    expect(validateUuid(VALID_UUID, 'goal_id').ok).toBe(true);
    expect(isValidUuid(VALID_UUID)).toBe(true);
    expect(isValidUuid('00000000-0000-0000-0000-000000000000')).toBe(false);
    expect(isValidUuid('ffffffff-ffff-ffff-ffff-ffffffffffff')).toBe(false);
    expect(validateUuid('bad-id', 'goal_id').ok).toBe(false);

    expect(validateTelegramId(123456789).ok).toBe(true);
    expect(validateTelegramId(0).ok).toBe(false);
    expect(validateTelegramId(-5).ok).toBe(false);
    expect(validateTelegramId(1.5).ok).toBe(false);

    expect(validateString('  GOALY AI  ', 'title', { min: 1, max: 20 })).toEqual({
      ok: true,
      data: 'GOALY AI',
    });
    expect(validateString('   ', 'title', { min: 1, max: 20 }).ok).toBe(false);

    expect(hasAtMostTwoDecimals(19.99)).toBe(true);
    expect(hasAtMostTwoDecimals(19.999)).toBe(false);
    expect(validateDecimalNumber(0.01, 'amount', { positive: true }).ok).toBe(true);
    expect(validateDecimalNumber(0, 'amount', { positive: true }).ok).toBe(false);

    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidLocalTime('09:00')).toBe(true);
    expect(isValidLocalTime('24:00')).toBe(false);

    expect(isValidLanguageCode('uz')).toBe(true);
    expect(isValidLanguageCode('en-US')).toBe(true);
    expect(isValidLanguageCode('')).toBe(false);
    expect(isValidLanguageCode('   ')).toBe(false);

    expect(isValidIanaTimeZone('Asia/Tashkent')).toBe(true);
    expect(isValidIanaTimeZone('UTC')).toBe(true);
    expect(isValidIanaTimeZone('Etc/UTC')).toBe(true);
    for (const badTz of [
      '',
      '   ',
      '+05:00',
      'UTC+5',
      'GMT-03:00',
      'Etc/GMT+5',
      'Etc/GMT-5',
      'Etc/GMT0',
      'Etc/GMT',
      'Mars/Olympus',
    ]) {
      expect(isValidIanaTimeZone(badTz)).toBe(false);
    }

    expect(validateScheduledWeekdays([1, 3, 5]).ok).toBe(true);
    expect(validateScheduledWeekdays([1, 1]).ok).toBe(false);
    expect(validateScheduledWeekdays([0]).ok).toBe(false);
    expect(validateWeeklyTargetCount(7).ok).toBe(true);
    expect(validateWeeklyTargetCount(8).ok).toBe(false);
  });

  it('rejects non-plain objects (Date, RegExp, Map, Set, Array) and accepts null-prototype objects', () => {
    const nonPlainInputs: unknown[] = [
      new Date(),
      /abc/,
      new Map(),
      new Set(),
      [],
      null,
      'string',
      42,
    ];

    for (const bad of nonPlainInputs) {
      expect(validateListGoalsQuery(bad).ok).toBe(false);
      expect(validateStatsOverviewQuery(bad).ok).toBe(false);
      expect(validateTodayTasksQuery(bad).ok).toBe(false);
      expect(validateCreateGoal(bad).ok).toBe(false);
      expect(validateUpdateGoal(bad).ok).toBe(false);
      expect(validateCreateTask(bad).ok).toBe(false);
      expect(validateUpdateTask(bad).ok).toBe(false);
      expect(validateCreateCheckInRequest(bad).ok).toBe(false);
      expect(validateUpdateCheckInRequest(bad).ok).toBe(false);
      expect(validateUpdateUserSettings(bad).ok).toBe(false);
    }

    const nullProtoSettings = Object.assign(Object.create(null), {
      timezone: 'Asia/Tashkent',
      weekly_summary_enabled: true,
    });
    expect(validateUpdateUserSettings(nullProtoSettings)).toEqual({
      ok: true,
      data: { timezone: 'Asia/Tashkent', weekly_summary_enabled: true },
    });
  });

  it('normalizes weight units to lowercase and whitespace-only description/note to null', () => {
    const weightRes = validateCreateGoal({
      title: 'Vazn',
      description: '   ',
      goal_type: 'weight',
      metric_mode: 'measurement',
      metric_direction: 'decrease',
      unit: 'KG',
      start_value: 85,
      target_value: 78,
      start_date: '2026-12-25',
      deadline_date: '2027-03-25',
    });
    expect(weightRes.ok).toBe(true);
    if (weightRes.ok) {
      expect(weightRes.data.unit).toBe('kg');
      expect(weightRes.data.description).toBeNull();
    }

    const updateDescRes = validateUpdateGoal({ description: '   ' });
    expect(updateDescRes).toEqual({ ok: true, data: { description: null } });

    const checkInNoteRes = validateCreateCheckInRequest({
      status: 'done',
      value_delta: 5,
      note: '   ',
      occurred_on: '2026-12-24',
      idempotency_key: IDEMP_UUID,
    });
    expect(checkInNoteRes.ok).toBe(true);
    if (checkInNoteRes.ok) {
      expect(checkInNoteRes.data.note).toBeNull();
    }

    expect(validateUpdateCheckInRequest({ note: '   ' })).toEqual({
      ok: true,
      data: { note: null },
    });
  });

  it('validates user settings including weekly summary options and strict list limit strings', () => {
    expect(
      validateUpdateUserSettings({
        timezone: 'Asia/Tashkent',
        weekly_summary_enabled: true,
        weekly_summary_weekday: 7,
      }).ok,
    ).toBe(true);
    expect(validateUpdateUserSettings({ weekly_summary_weekday: 0 }).ok).toBe(false);
    expect(validateUpdateUserSettings({ language_code: '   ' }).ok).toBe(false);
    expect(validateUpdateUserSettings({ timezone: '' }).ok).toBe(false);
    expect(validateUpdateUserSettings({}).ok).toBe(false);

    expect(validateListGoalsQuery({ limit: '25' })).toEqual({ ok: true, data: { limit: 25 } });
    for (const badLimit of [true, false, '', ' ', '25.0', '1e1', ' 10 ', '0', '51', null]) {
      expect(validateListGoalsQuery({ limit: badLimit }).ok).toBe(false);
    }
  });

  it('rejects client-injected entry_type and enforces server-resolved check-in modes', () => {
    expect(
      validateCreateCheckInRequest({
        entry_type: 'cumulative',
        status: 'done',
        value_delta: 10,
        occurred_on: '2026-12-24',
        idempotency_key: IDEMP_UUID,
      }).ok,
    ).toBe(false);

    expect(
      validateCheckInForMode(
        {
          status: 'done',
          value_delta: 12.5,
          occurred_on: '2026-12-24',
          idempotency_key: IDEMP_UUID,
        },
        'cumulative',
      ).ok,
    ).toBe(true);

    expect(
      validateCheckInForMode(
        {
          status: 'partial',
          recorded_value: 80,
          occurred_on: '2026-12-24',
          idempotency_key: IDEMP_UUID,
        },
        'measurement',
      ).ok,
    ).toBe(false);

    expect(
      validateCheckInForMode(
        {
          status: 'done',
          value_delta: 1,
          occurred_on: '2026-12-24',
          idempotency_key: IDEMP_UUID,
        },
        'habit',
      ).ok,
    ).toBe(false);
  });
});
