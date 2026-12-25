import { EndpointError } from 'sdk';
import { GoalyEndpointError } from './errors-core.js';
import { ERROR_CODES } from './constants.js';

/**
 * Telegram Serverless rasmiy EndpointError(description, parameters?) shartnomasi bilan
 * mos xato yaratuvchi helperlar.
 *
 * Rasmiy hujjatga ko'ra:
 * - `description` string bo'lishi shart;
 * - `parameters` plain JSON object bo'lishi shart (aks holda runtime TypeError otadi);
 * - Frontendda `err.type === 'ENDPOINT_ERROR'`, `err.message`, `err.parameters` ko'rinishida keladi.
 */

function isPlainObject(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function toPlainParameters(code, extra) {
  const params = {};
  if (isPlainObject(extra)) {
    for (const [key, value] of Object.entries(extra)) {
      if (key !== 'code' && value !== undefined) {
        params[key] = value;
      }
    }
  }
  params.code =
    typeof code === 'string' && code.trim().length > 0 ? code : ERROR_CODES.INTERNAL_ERROR;
  return params;
}

export function createEndpointError(code, message, extra) {
  const safeMessage =
    typeof message === 'string' && message.trim().length > 0
      ? message
      : 'So‘rovni bajarib bo‘lmadi';
  return new EndpointError(safeMessage, toPlainParameters(code, extra));
}

export function createValidationError(message = 'Kirish ma‘lumotlari noto‘g‘ri', details) {
  const extra =
    Array.isArray(details) && details.length > 0
      ? {
          details: details.map((issue) => ({
            field: String(issue.field ?? ''),
            message: String(issue.message ?? ''),
          })),
        }
      : undefined;

  return createEndpointError(ERROR_CODES.VALIDATION_ERROR, message, extra);
}

export function createNotFoundError(message = 'Resurs topilmadi', resource) {
  return createEndpointError(
    ERROR_CODES.NOT_FOUND,
    message,
    typeof resource === 'string' && resource.length > 0 ? { resource } : undefined,
  );
}

export function createForbiddenError(message = 'Ushbu amalga ruxsat yo‘q') {
  return createEndpointError(ERROR_CODES.FORBIDDEN, message);
}

export function createConflictError(
  message = 'Ma‘lumotlar ziddiyati yuz berdi',
  code = ERROR_CODES.CONFLICT,
) {
  return createEndpointError(code, message);
}

export function createInvalidStateError(
  message = 'Resurs joriy holatida bu amalni bajarib bo‘lmaydi',
  code = ERROR_CODES.INVALID_STATE,
) {
  return createEndpointError(code, message);
}

export function createRateLimitedError(retryAfterSeconds) {
  const extra =
    typeof retryAfterSeconds === 'number' && Number.isFinite(retryAfterSeconds)
      ? { retry_after: Math.max(1, Math.ceil(retryAfterSeconds)) }
      : undefined;
  return createEndpointError(
    ERROR_CODES.RATE_LIMITED,
    'Juda ko‘p so‘rov yuborildi, birozdan keyin urinib ko‘ring',
    extra,
  );
}

export function isEndpointError(err) {
  return err instanceof EndpointError || err instanceof GoalyEndpointError;
}

export function assertValid(validationResult, message = 'Kirish ma‘lumotlari noto‘g‘ri') {
  if (!validationResult || validationResult.ok !== true) {
    throw createValidationError(message, validationResult?.issues ?? []);
  }
  return validationResult.data;
}
