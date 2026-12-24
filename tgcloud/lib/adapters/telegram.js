import { api as sdkApiDefault, BotApiError } from 'sdk';

/**
 * Telegram Bot API Adapter (`tgcloud/lib/adapters/telegram.js`).
 *
 * Rasmiy `tgcloud-sdk.md` hujjatiga ko'ra:
 * - `api.<method>(params)` unwrapped `result` qaytaradi;
 * - Xato holatda `BotApiError` otadi (`.code`, `.description`, `.method`, `.parameters`).
 *
 * AT-MOST-ONCE qoidasi:
 * - Faqat aniq `429` (`retry_after`) javobi xavfsiz retry qilinadi;
 * - `403` foydalanuvchi botni bloklaganini bildiradi (`disableReminders: true`);
 * - Timeout / tarmoq uzilishi / noaniq `5xx` holatlari `ambiguous: true, retryable: false`
 *   deb tasniflanadi (dublikat Telegram xabari yuborilmasligi uchun).
 */

export function classifyTelegramError(err) {
  const isBotApiError =
    err instanceof BotApiError ||
    (err && typeof err === 'object' && typeof err.code === 'number');

  if (isBotApiError) {
    const code = err.code;
    const message = String(err.description || err.message || `Telegram API error ${code}`).slice(0, 255);

    if (code === 429) {
      const rawRetryAfter = Number(err.parameters?.retry_after);
      const retryAfterSeconds =
        Number.isFinite(rawRetryAfter) && rawRetryAfter > 0 ? Math.ceil(rawRetryAfter) : 5;
      return {
        kind: 'rate_limited',
        retryable: true,
        ambiguous: false,
        disableReminders: false,
        retryAfterSeconds,
        errorCode: 'TELEGRAM_429',
        message,
      };
    }

    if (code === 403) {
      return {
        kind: 'blocked',
        retryable: false,
        ambiguous: false,
        disableReminders: true,
        retryAfterSeconds: null,
        errorCode: 'TELEGRAM_403_BLOCKED',
        message,
      };
    }

    if (code >= 400 && code < 500) {
      return {
        kind: 'client_error',
        retryable: false,
        ambiguous: false,
        disableReminders: false,
        retryAfterSeconds: null,
        errorCode: `TELEGRAM_${code}`,
        message,
      };
    }

    return {
      kind: 'server_error',
      retryable: false,
      ambiguous: true,
      disableReminders: false,
      retryAfterSeconds: null,
      errorCode: `TELEGRAM_${code}_AMBIGUOUS`,
      message,
    };
  }

  return {
    kind: 'ambiguous_timeout',
    retryable: false,
    ambiguous: true,
    disableReminders: false,
    retryAfterSeconds: null,
    errorCode: 'TELEGRAM_TIMEOUT_AMBIGUOUS',
    message: String(err?.message || 'Telegram delivery outcome unknown').slice(0, 255),
  };
}

export function createTgCloudBotApiAdapter(sdkApi = sdkApiDefault) {
  return {
    async sendMessage(params) {
      return sdkApi.sendMessage(params);
    },
    async answerCallbackQuery(params) {
      return sdkApi.answerCallbackQuery(params);
    },
    classifyError: classifyTelegramError,
  };
}
