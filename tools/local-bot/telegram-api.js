function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function redactDiagnosticText(value, secret = '') {
  let safe = String(value ?? '').slice(0, 1_000);
  if (secret) safe = safe.replace(new RegExp(escapeRegExp(secret), 'g'), '[REDACTED]');
  return safe
    .replace(/https?:\/\/[^\s"'<>]+/gi, '[URL REDACTED]')
    .replace(/\b\d{6,}:[A-Za-z0-9_-]{20,}\b/g, '[TOKEN REDACTED]')
    .replace(/(authorization\s*[:=]\s*(?:bearer\s+)?)[^\s,;]+/gi, '$1[REDACTED]')
    .replace(/(access[_ -]?token\s*[:=]\s*)[^\s,;]+/gi, '$1[REDACTED]');
}

function diagnosticMessage({ kind, httpStatus, errorCode, description, retryAfterSeconds }) {
  if (kind === 'network') return 'Telegram Bot API network error; no HTTP response was received.';
  const details = [];
  if (httpStatus != null) details.push(`HTTP status ${httpStatus}`);
  if (errorCode != null) details.push(`Telegram error_code ${errorCode}`);
  if (description) details.push(`description: ${description}`);
  if (kind === 'rate_limited' && retryAfterSeconds != null) {
    details.push(`retry_after ${retryAfterSeconds}s`);
  }
  return `${kind === 'webhook_conflict' ? 'Telegram webhook conflict' : 'Telegram Bot API error'}${details.length ? ` (${details.join('; ')})` : ''}.`;
}

export class LocalTelegramApiError extends Error {
  constructor({ kind = 'api_error', httpStatus = null, errorCode = null, description = '', retryAfterSeconds = null, secret = '' } = {}) {
    const safeDescription = redactDiagnosticText(description, secret);
    const safeRetryAfterSeconds = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
      ? Math.ceil(retryAfterSeconds)
      : null;
    super(diagnosticMessage({
      kind, httpStatus, errorCode, description: safeDescription, retryAfterSeconds: safeRetryAfterSeconds,
    }));
    this.name = 'LocalTelegramApiError';
    this.kind = kind;
    this.httpStatus = Number.isInteger(httpStatus) ? httpStatus : null;
    this.errorCode = Number.isInteger(errorCode) ? errorCode : null;
    this.code = this.errorCode ?? this.httpStatus;
    this.description = safeDescription;
    this.retryAfterSeconds = safeRetryAfterSeconds;
    this.parameters = this.retryAfterSeconds ? { retry_after: this.retryAfterSeconds } : {};
  }
}

export class WebhookConflictError extends LocalTelegramApiError {
  constructor(details = {}) {
    super({ ...details, kind: 'webhook_conflict', httpStatus: details.httpStatus ?? 409, errorCode: details.errorCode ?? 409 });
    this.name = 'WebhookConflictError';
  }
}

export function createLocalTelegramApi(token, fetchImpl = globalThis.fetch) {
  if (typeof token !== 'string' || !token.trim()) throw new TypeError('A local bot token is required.');
  if (typeof fetchImpl !== 'function') throw new TypeError('Node.js built-in fetch is required.');

  async function call(method, payload) {
    let response;
    try {
      response = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch {
      throw new LocalTelegramApiError({ kind: 'network' });
    }

    let body;
    try {
      body = await response.json();
    } catch {
      throw new LocalTelegramApiError({
        kind: 'http_error',
        httpStatus: response.status,
        description: 'Telegram returned a non-JSON error response.',
      });
    }

    if (body?.ok !== true || !response.ok) {
      const errorCode = Number.isInteger(body?.error_code) ? body.error_code : null;
      const details = {
        httpStatus: response.status,
        errorCode,
        description: body?.description,
        retryAfterSeconds: body?.parameters?.retry_after,
        secret: token,
      };
      if (method === 'getUpdates' && (errorCode === 409 || response.status === 409)) {
        throw new WebhookConflictError(details);
      }
      const kind = errorCode === 401 || response.status === 401
        ? 'unauthorized'
        : errorCode === 429 || response.status === 429
          ? 'rate_limited'
          : 'api_error';
      throw new LocalTelegramApiError({ ...details, kind });
    }
    return body.result;
  }

  return {
    getUpdates({ offset = 0, timeout = 30 } = {}) {
      return call('getUpdates', { offset, timeout, allowed_updates: ['message', 'callback_query'] });
    },
    sendMessage(params) {
      return call('sendMessage', params);
    },
    answerCallbackQuery(params) {
      return call('answerCallbackQuery', params);
    },
    setMyCommands(commands) {
      return call('setMyCommands', { commands });
    },
    setChatMenuButton(menuButton) {
      return call('setChatMenuButton', { menu_button: menuButton });
    },
  };
}

export function createLocalBotApiAdapter(api) {
  return {
    sendMessage: (params) => api.sendMessage(params),
    answerCallbackQuery: (params) => api.answerCallbackQuery(params),
    classifyError(error) {
      if (error?.kind === 'rate_limited' || error?.code === 429) {
        return {
          kind: 'rate_limited', retryable: true, ambiguous: false, disableReminders: false,
          retryAfterSeconds: (error.retryAfterSeconds ?? Number(error.parameters?.retry_after)) || 5,
          errorCode: 'TELEGRAM_429', message: error.message,
        };
      }
      if (error?.errorCode === 403 || error?.code === 403) {
        return {
          kind: 'blocked', retryable: false, ambiguous: false, disableReminders: true,
          retryAfterSeconds: null, errorCode: 'TELEGRAM_403_BLOCKED', message: error.message,
        };
      }
      return {
        kind: error?.kind === 'network' ? 'ambiguous_timeout' : 'server_error',
        retryable: false, ambiguous: true, disableReminders: false,
        retryAfterSeconds: null, errorCode: 'TELEGRAM_LOCAL_API_ERROR',
        message: error?.message ?? 'Bot API request failed',
      };
    },
  };
}
