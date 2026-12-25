import { describe, expect, it } from 'vitest';
import type { UserPublic } from '@goaly/shared';
import { settingsDraftFromProfile, validateSettingsDraft, type SettingsDraft } from './settings-model.js';
import { createSubmissionGuard } from './goals-model.js';

const profile: UserPublic = {
  id: '00000000-0000-4000-8000-000000000001',
  telegram_id: 900000001,
  first_name: 'Demo User',
  full_name: 'Abbos Akbaraliyev',
  age: 24,
  gender: 'male',
  weight_kg: 74,
  onboarding_completed: true,
  username: null,
  language_code: 'uz',
  timezone: 'Asia/Tashkent',
  reminder_enabled: true,
  reminder_time_local: '09:00',
  weekly_summary_enabled: true,
  weekly_summary_weekday: 7,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

describe('settings model', () => {
  it('copies personal profile and preference fields from the profile', () => {
    const draft = settingsDraftFromProfile(profile);
    expect(draft).toEqual({
      full_name: 'Abbos Akbaraliyev',
      age: 24,
      gender: 'male',
      weight_kg: 74,
      language_code: 'uz',
      timezone: 'Asia/Tashkent',
      reminder_enabled: true,
      reminder_time_local: '09:00',
      weekly_summary_enabled: true,
      weekly_summary_weekday: 7,
    });
    expect(validateSettingsDraft(draft).success).toBe(true);
  });

  it('rejects invalid personal profile, language, time zone, time, and weekday values', () => {
    expect(validateSettingsDraft({ ...settingsDraftFromProfile(profile), age: 3 }).success).toBe(false);
    expect(validateSettingsDraft({ ...settingsDraftFromProfile(profile), weight_kg: 12 }).success).toBe(false);
    expect(validateSettingsDraft({ ...settingsDraftFromProfile(profile), full_name: 'A' }).success).toBe(false);
    expect(validateSettingsDraft({ ...settingsDraftFromProfile(profile), timezone: 'UTC+5' }).success).toBe(false);
    expect(validateSettingsDraft({ ...settingsDraftFromProfile(profile), reminder_time_local: '9am' }).success).toBe(false);
    expect(validateSettingsDraft({ ...settingsDraftFromProfile(profile), weekly_summary_weekday: 8 }).success).toBe(false);
    expect(validateSettingsDraft({ ...settingsDraftFromProfile(profile), language_code: 'Uzbek' }).success).toBe(false);
  });

  it('does not allow unsupported setting fields', () => {
    expect(
      validateSettingsDraft({
        ...settingsDraftFromProfile(profile),
        user_id: profile.id,
      } as SettingsDraft).success,
    ).toBe(false);
  });

  it('blocks a duplicate submission while the first save is in flight', async () => {
    let finish!: () => void;
    const guard = createSubmissionGuard();
    const first = guard(() => new Promise<void>((resolve) => { finish = resolve; }));
    await expect(guard(async () => 'duplicate')).resolves.toBeUndefined();
    finish();
    await first;
  });
});
