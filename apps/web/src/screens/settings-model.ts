import { updateUserSettingsSchema, type UpdateUserSettingsRequest, type UserPublic } from '@goaly/shared';

export type SettingsDraft = Pick<
  UserPublic,
  | 'language_code'
  | 'timezone'
  | 'reminder_enabled'
  | 'reminder_time_local'
  | 'weekly_summary_enabled'
  | 'weekly_summary_weekday'
>;

export function settingsDraftFromProfile(profile: UserPublic): SettingsDraft {
  return {
    language_code: profile.language_code,
    timezone: profile.timezone,
    reminder_enabled: profile.reminder_enabled,
    reminder_time_local: profile.reminder_time_local,
    weekly_summary_enabled: profile.weekly_summary_enabled,
    weekly_summary_weekday: profile.weekly_summary_weekday,
  };
}

export function validateSettingsDraft(draft: SettingsDraft) {
  return updateUserSettingsSchema.safeParse(draft) as
    | { success: true; data: UpdateUserSettingsRequest }
    | { success: false; error: { issues: Array<{ path: PropertyKey[]; message: string }> } };
}
