import { describe, expect, it } from 'vitest';
import {
  telegramAuthRequestSchema,
  updateUserSettingsSchema,
  userPublicSchema,
} from './user.js';

describe('user schemas', () => {
  it('validates safe public user profile', () => {
    const result = userPublicSchema.safeParse({
      id: '550e8400-e29b-41d4-a716-446655440000',
      telegram_id: 123456789,
      first_name: 'Ali',
      username: 'ali_dev',
      language_code: 'uz',
      timezone: 'Asia/Tashkent',
      reminder_enabled: true,
      reminder_time_local: '09:00',
      weekly_summary_enabled: true,
      weekly_summary_weekday: 7,
      created_at: '2026-12-24T10:00:00.000Z',
      updated_at: '2026-12-24T10:00:00.000Z',
    });

    expect(result.success).toBe(true);
  });

  it('rejects invalid language_code, timezone, or telegram_id', () => {
    const base = {
      id: '550e8400-e29b-41d4-a716-446655440000',
      telegram_id: 123456789,
      first_name: 'Ali',
      username: null,
      language_code: 'uz',
      timezone: 'Asia/Tashkent',
      reminder_enabled: true,
      reminder_time_local: '09:00',
      weekly_summary_enabled: true,
      weekly_summary_weekday: 7,
      created_at: '2026-12-24T10:00:00.000Z',
      updated_at: '2026-12-24T10:00:00.000Z',
    };

    expect(userPublicSchema.safeParse({ ...base, language_code: 'UZB!' }).success).toBe(false);
    expect(userPublicSchema.safeParse({ ...base, timezone: 'UTC+5' }).success).toBe(false);
    expect(userPublicSchema.safeParse({ ...base, telegram_id: 0 }).success).toBe(false);
  });

  it('validates telegram auth request and rejects untrusted extra fields like telegram_id', () => {
    expect(
      telegramAuthRequestSchema.safeParse({
        init_data: 'query_id=AA&user=%7B%7D&auth_date=1700000000&hash=abc',
        timezone: 'Europe/Berlin',
      }).success,
    ).toBe(true);

    expect(
      telegramAuthRequestSchema.safeParse({
        init_data: 'valid',
        telegram_id: 999,
      }).success,
    ).toBe(false);

    expect(telegramAuthRequestSchema.safeParse({ init_data: '' }).success).toBe(false);
  });

  it('validates user settings update including weekly summary fields and rejects empty payload', () => {
    expect(
      updateUserSettingsSchema.safeParse({
        timezone: 'America/Chicago',
        language_code: 'en-US',
        reminder_time_local: '08:30',
        weekly_summary_enabled: false,
        weekly_summary_weekday: 7,
      }).success,
    ).toBe(true);

    expect(updateUserSettingsSchema.safeParse({ weekly_summary_weekday: 0 }).success).toBe(false);
    expect(updateUserSettingsSchema.safeParse({ weekly_summary_weekday: 8 }).success).toBe(false);
    expect(updateUserSettingsSchema.safeParse({}).success).toBe(false);
    expect(updateUserSettingsSchema.safeParse({ timezone: '+05:00' }).success).toBe(false);
    expect(updateUserSettingsSchema.safeParse({ timezone: 'Etc/GMT+5' }).success).toBe(false);
  });

  it('validates personal onboarding fields (full_name, age, gender, weight_kg, onboarding_completed)', () => {
    expect(
      updateUserSettingsSchema.safeParse({
        full_name: 'Abbos Akbaraliyev',
        age: 24,
        gender: 'male',
        weight_kg: 74.5,
        onboarding_completed: true,
      }).success,
    ).toBe(true);

    expect(updateUserSettingsSchema.safeParse({ full_name: 'A' }).success).toBe(false);
    expect(updateUserSettingsSchema.safeParse({ age: 4 }).success).toBe(false);
    expect(updateUserSettingsSchema.safeParse({ age: 121 }).success).toBe(false);
    expect(updateUserSettingsSchema.safeParse({ age: 24.5 }).success).toBe(false);
    expect(updateUserSettingsSchema.safeParse({ gender: 'other' }).success).toBe(false);
    expect(updateUserSettingsSchema.safeParse({ weight_kg: 19 }).success).toBe(false);
    expect(updateUserSettingsSchema.safeParse({ weight_kg: 301 }).success).toBe(false);
    expect(updateUserSettingsSchema.safeParse({ weight_kg: 72.123 }).success).toBe(false);
  });
});
