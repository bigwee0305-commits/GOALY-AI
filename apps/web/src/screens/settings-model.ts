import {
  updateUserSettingsSchema,
  type UpdateUserSettingsRequest,
  type UserGender,
  type UserPublic,
} from '@goaly/shared';

export interface SettingsDraft {
  full_name: string | null;
  age: number | null;
  gender: UserGender | null;
  weight_kg: number | null;
  language_code: string;
  timezone: string;
  reminder_enabled: boolean;
  reminder_time_local: string;
  weekly_summary_enabled: boolean;
  weekly_summary_weekday: number;
}

export function settingsDraftFromProfile(profile: UserPublic): SettingsDraft {
  return {
    full_name: profile.full_name ?? null,
    age: profile.age ?? null,
    gender: profile.gender ?? null,
    weight_kg: profile.weight_kg ?? null,
    language_code: profile.language_code,
    timezone: profile.timezone,
    reminder_enabled: profile.reminder_enabled,
    reminder_time_local: profile.reminder_time_local,
    weekly_summary_enabled: profile.weekly_summary_enabled,
    weekly_summary_weekday: profile.weekly_summary_weekday,
  };
}

export function validateSettingsDraft(draft: SettingsDraft) {
  const payload = {
    ...draft,
    full_name: draft.full_name !== null && draft.full_name.trim() === '' ? null : draft.full_name,
  };
  return updateUserSettingsSchema.safeParse(payload) as
    | { success: true; data: UpdateUserSettingsRequest }
    | { success: false; error: { issues: Array<{ path: PropertyKey[]; message: string }> } };
}
