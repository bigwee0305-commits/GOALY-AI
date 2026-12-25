import { DEFAULT_LANGUAGE_CODE, DEFAULT_TIMEZONE, TEXT_LIMITS } from '../constants.js';
import {
  assertCoreValid as assertValid,
  createCoreForbiddenError as createForbiddenError,
  createCoreNotFoundError as createNotFoundError,
} from '../errors-core.js';
import {
  isValidIanaTimeZone,
  isValidLanguageCode,
  isValidTelegramUsername,
  validateTelegramId,
  validateUpdateUserSettings,
} from '../validation.js';

export function toPublicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    telegram_id: user.telegram_id,
    first_name: user.first_name,
    username: user.username ?? null,
    language_code: user.language_code,
    timezone: user.timezone,
    reminder_enabled: Boolean(user.reminder_enabled),
    reminder_time_local: user.reminder_time_local,
    weekly_summary_enabled: Boolean(user.weekly_summary_enabled),
    weekly_summary_weekday: user.weekly_summary_weekday,
    created_at: user.created_at,
    updated_at: user.updated_at,
  };
}

function sanitizeTelegramProfile(tgUser, fallbackTimezone) {
  if (!tgUser || typeof tgUser !== 'object') {
    throw createForbiddenError('Telegram foydalanuvchi konteksti tasdiqlanmagan');
  }
  const tgIdRes = validateTelegramId(tgUser.id, 'telegram_id');
  if (!tgIdRes.ok) {
    throw createForbiddenError('Telegram foydalanuvchi ID noto‘g‘ri');
  }

  const rawFirstName = typeof tgUser.first_name === 'string' ? tgUser.first_name.trim() : '';
  const firstName = (rawFirstName || 'User').slice(0, TEXT_LIMITS.FIRST_NAME_MAX);
  const username =
    typeof tgUser.username === 'string' && isValidTelegramUsername(tgUser.username)
      ? tgUser.username.trim()
      : null;
  const languageCode =
    typeof tgUser.language_code === 'string' && isValidLanguageCode(tgUser.language_code)
      ? tgUser.language_code.trim()
      : DEFAULT_LANGUAGE_CODE;
  const timezone =
    typeof fallbackTimezone === 'string' && isValidIanaTimeZone(fallbackTimezone)
      ? fallbackTimezone
      : DEFAULT_TIMEZONE;

  return {
    telegram_id: tgIdRes.data,
    first_name: firstName,
    username,
    language_code: languageCode,
    timezone,
  };
}

export function createAuthService({ repos, clock, idGenerator }) {
  return {
    /**
     * Mini App endpoint kontekstidan (`ctx.initData.user`) foydalanuvchini aniqlaydi.
     * Client yuborgan `user_id` yoki `telegram_id` ga HECH QACHON ishonilmaydi.
     */
    async resolveMiniAppUser(ctx, { timezone } = {}) {
      const tgUser = ctx?.initData?.user;
      const profile = sanitizeTelegramProfile(tgUser, timezone);
      const user = await repos.users.upsertFromTelegramUser({
        id: idGenerator.nextUuid(),
        ...profile,
        now: clock.nowUtcIso(),
      });
      return user;
    },

    /**
     * Bot update handleridan (`message.from` / `callbackQuery.from`) foydalanuvchini aniqlaydi.
     */
    async resolveBotUser(telegramUser) {
      const profile = sanitizeTelegramProfile(telegramUser);
      const user = await repos.users.upsertFromTelegramUser({
        id: idGenerator.nextUuid(),
        ...profile,
        now: clock.nowUtcIso(),
      });
      return user;
    },

    async getProfile(userId) {
      const user = await repos.users.findById(userId);
      if (!user) throw createNotFoundError('Foydalanuvchi topilmadi', 'user');
      return { user: toPublicUser(user) };
    },

    async updateSettings(userId, input) {
      const patch = assertValid(validateUpdateUserSettings(input));
      const updated = await repos.users.updateSettings(userId, patch, clock.nowUtcIso());
      if (!updated) throw createNotFoundError('Foydalanuvchi topilmadi', 'user');
      return { user: toPublicUser(updated) };
    },
  };
}
