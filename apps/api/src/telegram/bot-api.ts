export interface TelegramInlineButton {
  text: string;
  callback_data?: string;
  web_app?: { url: string };
}

export interface TelegramInlineKeyboardMarkup {
  inline_keyboard: TelegramInlineButton[][];
}

export interface TelegramBotApi {
  sendMessage(params: {
    chat_id: number;
    text: string;
    reply_markup?: TelegramInlineKeyboardMarkup;
  }): Promise<{ message_id: number }>;
  answerCallbackQuery(params: {
    callback_query_id: string;
    text?: string;
  }): Promise<boolean>;
  setMyCommands(commands: ReadonlyArray<{ command: string; description: string }>): Promise<boolean>;
  setChatMenuButton(menuButton: Record<string, unknown>): Promise<boolean>;
  createInvoiceLink?(params: {
    title: string;
    description: string;
    payload: string;
    currency: string;
    prices: ReadonlyArray<{ label: string; amount: number }>;
    provider_token?: string;
  }): Promise<string>;
  answerPreCheckoutQuery?(params: {
    pre_checkout_query_id: string;
    ok: boolean;
    error_message?: string;
  }): Promise<boolean>;
}

export class WorkerTelegramApiError extends Error {
  readonly status: number | null;
  readonly errorCode: number | null;
  readonly retryAfterSeconds: number | null;

  constructor(
    message: string,
    status: number | null = null,
    errorCode: number | null = null,
    retryAfterSeconds: number | null = null,
  ) {
    super(message);
    this.name = 'WorkerTelegramApiError';
    this.status = status;
    this.errorCode = errorCode;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function redactSecret(text: string, secret: string): string {
  const safe = text.slice(0, 500).replace(/https?:\/\/[^\s"'<>]+/gi, '[URL REDACTED]');
  return secret ? safe.split(secret).join('[REDACTED]') : safe;
}

export function createWorkerTelegramApi(
  botToken: string,
  fetchImpl: typeof fetch = fetch,
): TelegramBotApi {
  async function call<T>(method: string, payload: Record<string, unknown>): Promise<T> {
    let response: Response;
    try {
      response = await fetchImpl(`https://api.telegram.org/bot${botToken}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch {
      throw new WorkerTelegramApiError(`Telegram Bot API network failure on ${method}.`);
    }

    let body: {
      ok?: boolean;
      result?: T;
      error_code?: number;
      description?: string;
      parameters?: { retry_after?: number };
    };
    try {
      body = (await response.json()) as {
        ok?: boolean;
        result?: T;
        error_code?: number;
        description?: string;
        parameters?: { retry_after?: number };
      };
    } catch {
      throw new WorkerTelegramApiError(
        `Telegram Bot API returned non-JSON on ${method} (HTTP ${response.status}).`,
        response.status,
      );
    }

    if (!response.ok || body.ok !== true) {
      const desc = redactSecret(String(body.description ?? 'Unknown Telegram error'), botToken);
      const rawRetry = Number(body.parameters?.retry_after);
      const retryAfter = Number.isFinite(rawRetry) && rawRetry > 0 ? Math.ceil(rawRetry) : null;
      throw new WorkerTelegramApiError(
        `Telegram Bot API error on ${method}: ${desc}`,
        response.status,
        typeof body.error_code === 'number' ? body.error_code : null,
        retryAfter,
      );
    }

    return body.result as T;
  }

  return {
    sendMessage(params) {
      return call<{ message_id: number }>('sendMessage', params);
    },
    answerCallbackQuery(params) {
      return call<boolean>('answerCallbackQuery', params);
    },
    setMyCommands(commands) {
      return call<boolean>('setMyCommands', { commands });
    },
    setChatMenuButton(menuButton) {
      return call<boolean>('setChatMenuButton', { menu_button: menuButton });
    },
    createInvoiceLink(params) {
      return call<string>('createInvoiceLink', {
        title: params.title,
        description: params.description,
        payload: params.payload,
        currency: params.currency,
        prices: params.prices,
        provider_token: params.provider_token ?? '',
      });
    },
    answerPreCheckoutQuery(params) {
      return call<boolean>('answerPreCheckoutQuery', params);
    },
  };
}
