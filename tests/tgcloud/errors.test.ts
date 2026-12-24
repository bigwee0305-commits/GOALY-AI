import { describe, expect, it } from 'vitest';
import { ERROR_CODES } from '../../tgcloud/lib/constants.js';
import {
  assertValid,
  createConflictError,
  createEndpointError,
  createForbiddenError,
  createInvalidStateError,
  createNotFoundError,
  createRateLimitedError,
  createValidationError,
  isEndpointError,
} from '../../tgcloud/lib/errors.js';
import { EndpointError } from './helpers/tgcloud-sdk-harness.js';

describe('tgcloud/lib/errors.js', () => {
  it('creates EndpointError instances with plain machine-readable parameters (without relying on undocumented server .message)', () => {
    const validationErr = createValidationError('Validatsiya xatosi', [
      { field: 'title', message: 'Bo‘sh bo‘lmasligi kerak' },
    ]);
    expect(validationErr).toBeInstanceOf(EndpointError);
    expect(isEndpointError(validationErr)).toBe(true);
    expect(validationErr.parameters).toEqual({
      code: ERROR_CODES.VALIDATION_ERROR,
      details: [{ field: 'title', message: 'Bo‘sh bo‘lmasligi kerak' }],
    });

    const notFoundErr = createNotFoundError('Maqsad topilmadi', 'goal');
    expect(notFoundErr).toBeInstanceOf(EndpointError);
    expect(notFoundErr.parameters).toEqual({ code: ERROR_CODES.NOT_FOUND, resource: 'goal' });

    const forbiddenErr = createForbiddenError();
    expect(forbiddenErr).toBeInstanceOf(EndpointError);
    expect(forbiddenErr.parameters).toEqual({ code: ERROR_CODES.FORBIDDEN });

    const conflictErr = createConflictError(
      'Takroriy kalit',
      ERROR_CODES.IDEMPOTENCY_KEY_CONFLICT,
    );
    expect(conflictErr).toBeInstanceOf(EndpointError);
    expect(conflictErr.parameters).toEqual({ code: ERROR_CODES.IDEMPOTENCY_KEY_CONFLICT });

    const stateErr = createInvalidStateError('Maqsad arxivlangan');
    expect(stateErr).toBeInstanceOf(EndpointError);
    expect(stateErr.parameters).toEqual({ code: ERROR_CODES.INVALID_STATE });

    const rateErr = createRateLimitedError(12.2);
    expect(rateErr).toBeInstanceOf(EndpointError);
    expect(rateErr.parameters).toEqual({ code: ERROR_CODES.RATE_LIMITED, retry_after: 13 });

    // retry_after edge values
    expect(createRateLimitedError(0).parameters).toEqual({
      code: ERROR_CODES.RATE_LIMITED,
      retry_after: 1,
    });
    expect(createRateLimitedError(-5).parameters).toEqual({
      code: ERROR_CODES.RATE_LIMITED,
      retry_after: 1,
    });
    expect(createRateLimitedError(Number.NaN).parameters).toEqual({
      code: ERROR_CODES.RATE_LIMITED,
    });
    expect(createRateLimitedError(Number.POSITIVE_INFINITY).parameters).toEqual({
      code: ERROR_CODES.RATE_LIMITED,
    });
  });

  it('prevents error code spoofing via extra.code and ignores non-plain extra objects', () => {
    const spoofed = createEndpointError(ERROR_CODES.CONFLICT, 'Ziddiyat', {
      code: 'SPOOFED_CODE',
      resource: 'check_in',
      ignored: undefined,
    });
    expect(spoofed).toBeInstanceOf(EndpointError);
    expect(spoofed.parameters).toEqual({
      code: ERROR_CODES.CONFLICT,
      resource: 'check_in',
    });

    // Non-plain objects passed as extra are ignored safely
    const withDateExtra = createEndpointError(
      ERROR_CODES.NOT_FOUND,
      'Topilmadi',
      new Date() as unknown as Record<string, unknown>,
    );
    expect(withDateExtra.parameters).toEqual({ code: ERROR_CODES.NOT_FOUND });

    // Empty/invalid code falls back to INTERNAL_ERROR
    const emptyCode = createEndpointError('', '   ');
    expect(emptyCode.parameters).toEqual({ code: ERROR_CODES.INTERNAL_ERROR });
  });

  it('unwraps valid result or throws EndpointError in assertValid', () => {
    expect(assertValid({ ok: true, data: { id: 'abc' } })).toEqual({ id: 'abc' });

    try {
      assertValid({ ok: false, issues: [{ field: 'unit', message: 'Majburiy' }] });
      expect.unreachable('assertValid must throw on invalid result');
    } catch (err) {
      expect(isEndpointError(err)).toBe(true);
      expect((err as EndpointError).parameters).toEqual({
        code: ERROR_CODES.VALIDATION_ERROR,
        details: [{ field: 'unit', message: 'Majburiy' }],
      });
    }
  });

  it('distinguishes EndpointError from generic Error', () => {
    expect(isEndpointError(new Error('internal'))).toBe(false);
    expect(isEndpointError(null)).toBe(false);
  });
});
