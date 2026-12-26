export type EndpointClientErrorKind = 'endpoint' | 'auth' | 'platform' | 'unknown';

export interface EndpointValidationDetail {
  field: string;
  message: string;
}

export interface EndpointClientError extends Error {
  readonly kind: EndpointClientErrorKind;
  readonly type?: string;
  readonly code?: string;
  readonly parameters?: Record<string, unknown>;
  readonly details?: EndpointValidationDetail[];
}

const USER_MESSAGES: Record<string, string> = {
  TELEGRAM_SDK_UNAVAILABLE: 'Telegram Mini App API topilmadi. Ilovani Telegram ichida oching yoki demo rejimini tanlang.',
  UNAUTHORIZED: 'Sessiya muddati tugagan yoki tasdiqlanmadi. Ilovani Telegram ichida qayta oching.',
  AUTH_EXPIRED: 'Telegram sessiyasi eskirgan. Ilovani yopib, botdan qayta oching.',
  INVALID_INIT_DATA: 'Telegram autentifikatsiya ma’lumotlari noto‘g‘ri. Ilovani bot orqali qayta oching.',
  FORBIDDEN: 'Bu amalni bajarishga ruxsat yo‘q.',
  PRO_REQUIRED: 'Bu imkoniyat GOALY PRO tarifida ochiladi. Profil bo‘limidan PRO oling yoki 3 ta do‘st taklif qiling!',
  INVALID_PIN: 'PIN-kod noto‘g‘ri. Qayta urinib ko‘ring.',
  NOT_FOUND: 'So‘ralgan ma’lumot topilmadi.',
  CONFLICT: 'Ma’lumotlar o‘zgargan. Yangilab, qayta urinib ko‘ring.',
  IDEMPOTENCY_KEY_CONFLICT: 'Bu progress qaydi avval yuborilgan. Ma’lumotlarni yangilab ko‘ring.',
  INVALID_STATE: 'Bu amalni hozirgi holatda bajarib bo‘lmaydi.',
  INVALID_JSON: 'Yuborilgan so‘rov formati noto‘g‘ri.',
  VALIDATION_ERROR: 'Kiritilgan ma’lumotlarni tekshirib, qayta urinib ko‘ring.',
  RATE_LIMITED: 'Juda ko‘p so‘rov yuborildi. Birozdan keyin qayta urinib ko‘ring.',
  SERVICE_UNAVAILABLE: 'Backend xizmati hozircha sozlanmagan yoki vaqtincha band.',
  INTERNAL_SERVER_ERROR: 'Serverda vaqtinchalik xatolik yuz berdi. Qayta urinib ko‘ring.',
  INTERNAL_ERROR: 'Serverda vaqtinchalik xatolik yuz berdi. Qayta urinib ko‘ring.',
  MOCK_ERROR: 'Demo so‘rovida xatolik yuz berdi. Qayta urinib ko‘ring.',
};

export function getUserFacingErrorMessage(value: unknown, fallback: string): string {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return fallback;
  const candidate = value as Partial<EndpointClientError>;
  if (candidate.details?.length) return candidate.details.map((detail) => detail.message).join(' ');
  if (candidate.type === 'TELEGRAM_SDK_UNAVAILABLE') return USER_MESSAGES.TELEGRAM_SDK_UNAVAILABLE!;
  if (candidate.code && USER_MESSAGES[candidate.code]) return USER_MESSAGES[candidate.code]!;
  if (candidate.kind === 'endpoint' && typeof candidate.message === 'string' && candidate.message.trim()) {
    return candidate.message;
  }
  return fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function readDetails(parameters: Record<string, unknown> | undefined) {
  const details = parameters?.details;
  if (!Array.isArray(details)) return undefined;

  const validDetails = details.filter(
    (item): item is EndpointValidationDetail =>
      isRecord(item) && typeof item.field === 'string' && typeof item.message === 'string',
  );
  return validDetails.length > 0 ? validDetails : undefined;
}

export function createEndpointClientError(
  kind: EndpointClientErrorKind,
  message: string,
  options: {
    type?: string;
    code?: string;
    parameters?: Record<string, unknown>;
  } = {},
): EndpointClientError {
  const error = new Error(message) as EndpointClientError;
  const details = readDetails(options.parameters);
  Object.assign(error, {
    kind,
    ...(options.type ? { type: options.type } : {}),
    ...(options.code ? { code: options.code } : {}),
    ...(options.parameters ? { parameters: options.parameters } : {}),
    ...(details ? { details } : {}),
  });
  return error;
}

export function normalizeEndpointError(value: unknown): EndpointClientError {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return createEndpointClientError(
      'unknown',
      value instanceof Error ? value.message : 'The request could not be completed.',
    );
  }

  const candidate = value as Record<string, unknown>;
  const type = typeof candidate.type === 'string' ? candidate.type : undefined;
  const candidateMessage =
    typeof candidate.message === 'string' && candidate.message.trim()
      ? candidate.message
      : 'The request could not be completed.';
  const parameters = isRecord(candidate.parameters) ? candidate.parameters : undefined;
  const rawCode = parameters?.code;
  const code = typeof rawCode === 'string' ? rawCode : undefined;
  const message = type || code ? candidateMessage : 'The request could not be completed.';
  const kind: EndpointClientErrorKind =
    code === 'FORBIDDEN'
      ? 'auth'
      : type === 'ENDPOINT_ERROR'
        ? 'endpoint'
        : type
          ? 'platform'
          : 'unknown';

  return createEndpointClientError(kind, message, { type, code, parameters });
}
