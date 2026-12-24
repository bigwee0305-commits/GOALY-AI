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
