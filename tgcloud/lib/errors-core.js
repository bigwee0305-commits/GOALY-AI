import { ERROR_CODES } from './constants.js';

function isPlainObject(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export class GoalyEndpointError extends Error {
  constructor(description, parameters) {
    super(description);
    this.name = 'EndpointError';
    this.type = 'ENDPOINT_ERROR';
    this.parameters = parameters;
  }
}

export function createCoreEndpointError(code, message, extra) {
  const parameters = {};
  if (isPlainObject(extra)) {
    for (const [key, value] of Object.entries(extra)) {
      if (key !== 'code' && value !== undefined) parameters[key] = value;
    }
  }
  parameters.code = typeof code === 'string' && code.trim() ? code : ERROR_CODES.INTERNAL_ERROR;
  const safeMessage = typeof message === 'string' && message.trim() ? message : 'So‘rovni bajarib bo‘lmadi';
  return new GoalyEndpointError(safeMessage, parameters);
}

export function createCoreValidationError(message = 'Kirish ma‘lumotlari noto‘g‘ri', details) {
  const extra = Array.isArray(details) && details.length > 0
    ? { details: details.map((issue) => ({ field: String(issue.field ?? ''), message: String(issue.message ?? '') })) }
    : undefined;
  return createCoreEndpointError(ERROR_CODES.VALIDATION_ERROR, message, extra);
}

export function createCoreNotFoundError(message = 'Resurs topilmadi', resource) {
  return createCoreEndpointError(ERROR_CODES.NOT_FOUND, message,
    typeof resource === 'string' && resource.length > 0 ? { resource } : undefined);
}

export function createCoreForbiddenError(message = 'Ushbu amalga ruxsat yo‘q') {
  return createCoreEndpointError(ERROR_CODES.FORBIDDEN, message);
}

export function createCoreConflictError(message = 'Ma‘lumotlar ziddiyati yuz berdi', code = ERROR_CODES.CONFLICT) {
  return createCoreEndpointError(code, message);
}

export function createCoreInvalidStateError(
  message = 'Resurs joriy holatida bu amalni bajarib bo‘lmaydi', code = ERROR_CODES.INVALID_STATE,
) {
  return createCoreEndpointError(code, message);
}

export function createCoreRateLimitedError(retryAfterSeconds) {
  const extra = typeof retryAfterSeconds === 'number' && Number.isFinite(retryAfterSeconds)
    ? { retry_after: Math.max(1, Math.ceil(retryAfterSeconds)) }
    : undefined;
  return createCoreEndpointError(ERROR_CODES.RATE_LIMITED,
    'Juda ko‘p so‘rov yuborildi, birozdan keyin urinib ko‘ring', extra);
}

export function assertCoreValid(validationResult, message = 'Kirish ma‘lumotlari noto‘g‘ri') {
  if (!validationResult || validationResult.ok !== true) {
    throw createCoreValidationError(message, validationResult?.issues ?? []);
  }
  return validationResult.data;
}

export {
  assertCoreValid as assertValid,
  createCoreConflictError as createConflictError,
  createCoreForbiddenError as createForbiddenError,
  createCoreInvalidStateError as createInvalidStateError,
  createCoreNotFoundError as createNotFoundError,
  createCoreRateLimitedError as createRateLimitedError,
  createCoreValidationError as createValidationError,
};
