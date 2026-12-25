import { DEFAULT_LANGUAGE_CODE, isValidIanaTimeZone } from '@goaly/shared';
import { bytesToHex, hmacSha256, timingSafeEqualStrings, utf8ToBytes } from './crypto.js';

const FIRST_NAME_MAX_LENGTH = 100;

export interface VerifiedTelegramUser {
  telegram_id: number;
  first_name: string;
  full_name: string | null;
  username: string | null;
  language_code: string;
}

export interface VerifiedInitData {
  user: VerifiedTelegramUser;
  auth_date: number;
  query_id: string | null;
}

export type InitDataVerifyResult =
  | { ok: true; data: VerifiedInitData }
  | { ok: false; code: 'INVALID_INIT_DATA' | 'EXPIRED_INIT_DATA'; message: string };

const DEFAULT_MAX_AGE_SECONDS = 300; // 5 minutes
const MAX_FUTURE_SKEW_SECONDS = 60;

function sanitizeTelegramUser(raw: unknown): VerifiedTelegramUser | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const id = Number(record.id);
  if (!Number.isSafeInteger(id) || id <= 0) return null;

  const rawFirstName = typeof record.first_name === 'string' ? record.first_name.trim() : '';
  const firstName = (rawFirstName || 'User').slice(0, FIRST_NAME_MAX_LENGTH);
  const rawLastName = typeof record.last_name === 'string' ? record.last_name.trim() : '';
  const combinedName = [rawFirstName, rawLastName].filter(Boolean).join(' ').slice(0, 120);
  const fullName = combinedName.length >= 2 ? combinedName : null;

  const rawUsername = typeof record.username === 'string' ? record.username.trim() : '';
  const username =
    rawUsername && /^[A-Za-z0-9_]{3,64}$/.test(rawUsername) ? rawUsername : null;

  const rawLang = typeof record.language_code === 'string' ? record.language_code.trim() : '';
  const languageCode =
    rawLang && /^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{2,8})?$/.test(rawLang)
      ? rawLang.toLowerCase()
      : DEFAULT_LANGUAGE_CODE;

  return {
    telegram_id: id,
    first_name: firstName,
    full_name: fullName,
    username,
    language_code: languageCode,
  };
}

/**
 * Verifies Telegram Mini App `initData` per official Telegram WebAppData rules:
 * 1. Secret key = HMAC-SHA256("WebAppData", BOT_TOKEN)
 * 2. Data check string = sorted `key=value` pairs joined by `\n` (excluding `hash`)
 * 3. Expected hash = hex(HMAC-SHA256(secret_key, data_check_string))
 * 4. Constant-time digest comparison + `auth_date` freshness check
 */
export async function verifyTelegramInitData(
  initData: string,
  botToken: string,
  options: { nowMs?: number; maxAgeSeconds?: number } = {},
): Promise<InitDataVerifyResult> {
  if (!initData || typeof initData !== 'string' || !botToken) {
    return { ok: false, code: 'INVALID_INIT_DATA', message: 'Telegram initData noto‘g‘ri.' };
  }

  const params = new URLSearchParams(initData);
  const providedHash = params.get('hash');
  if (!providedHash || !/^[0-9a-fA-F]{64}$/.test(providedHash)) {
    return { ok: false, code: 'INVALID_INIT_DATA', message: 'Telegram imzosi (hash) topilmadi.' };
  }

  const rawAuthDate = params.get('auth_date');
  if (!rawAuthDate || !/^\d+$/.test(rawAuthDate)) {
    return { ok: false, code: 'INVALID_INIT_DATA', message: 'auth_date noto‘g‘ri.' };
  }
  const authDate = Number.parseInt(rawAuthDate, 10);
  const nowSeconds = Math.floor((options.nowMs ?? Date.now()) / 1000);
  const maxAge = options.maxAgeSeconds ?? DEFAULT_MAX_AGE_SECONDS;

  if (authDate > nowSeconds + MAX_FUTURE_SKEW_SECONDS) {
    return { ok: false, code: 'INVALID_INIT_DATA', message: 'auth_date kelajak vaqtini ko‘rsatmoqda.' };
  }
  if (nowSeconds - authDate > maxAge) {
    return {
      ok: false,
      code: 'EXPIRED_INIT_DATA',
      message: 'Telegram sessiyasi eskirgan. Mini App’ni qayta oching.',
    };
  }

  const pairs: string[] = [];
  for (const [key, value] of params.entries()) {
    if (key === 'hash') continue;
    pairs.push(`${key}=${value}`);
  }
  pairs.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const dataCheckString = pairs.join('\n');

  const secretKey = await hmacSha256(utf8ToBytes('WebAppData'), utf8ToBytes(botToken));
  const expectedHash = bytesToHex(await hmacSha256(secretKey, utf8ToBytes(dataCheckString)));
  const validSignature = await timingSafeEqualStrings(providedHash.toLowerCase(), expectedHash);

  if (!validSignature) {
    return { ok: false, code: 'INVALID_INIT_DATA', message: 'Telegram initData imzosi mos kelmadi.' };
  }

  const rawUserJson = params.get('user');
  if (!rawUserJson) {
    return { ok: false, code: 'INVALID_INIT_DATA', message: 'Telegram foydalanuvchi ma’lumoti topilmadi.' };
  }

  let parsedUser: unknown;
  try {
    parsedUser = JSON.parse(rawUserJson);
  } catch {
    return { ok: false, code: 'INVALID_INIT_DATA', message: 'Telegram user JSON noto‘g‘ri.' };
  }

  const user = sanitizeTelegramUser(parsedUser);
  if (!user) {
    return { ok: false, code: 'INVALID_INIT_DATA', message: 'Telegram foydalanuvchi ID noto‘g‘ri.' };
  }

  return {
    ok: true,
    data: {
      user,
      auth_date: authDate,
      query_id: params.get('query_id'),
    },
  };
}

export function resolveSafeTimezone(timezone: string | undefined): string {
  if (timezone && isValidIanaTimeZone(timezone)) return timezone;
  return 'Asia/Tashkent';
}
