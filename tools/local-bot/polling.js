import { LocalTelegramApiError, WebhookConflictError } from './telegram-api.js';

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export function formatPollingError(error) {
  if (error instanceof WebhookConflictError) return error.message;
  if (error instanceof LocalTelegramApiError) {
    if (error.kind === 'unauthorized') {
      return `Telegram authentication failed. Check the locally configured bot token. ${error.message}`;
    }
    if (error.kind === 'rate_limited') {
      return `Telegram rate limit reached. ${error.message}`;
    }
    if (error.kind === 'network') return error.message;
    return error.message;
  }
  return 'Local update handler failed; offset was not advanced. Retrying safely.';
}

export function createLongPollingRunner({
  api,
  messageHandler,
  callbackQueryHandler,
  offsetStore,
  wait = sleep,
  onError = () => undefined,
  timeoutSeconds = 30,
  maxBackoffMs = 30_000,
}) {
  let offset;
  let stopped = false;

  async function pollOnce() {
    if (offset === undefined) {
      const savedOffset = await offsetStore.loadUpdateOffset();
      offset = Number.isSafeInteger(savedOffset) && savedOffset >= 0 ? savedOffset : 0;
    }
    const updates = await api.getUpdates({ offset, timeout: timeoutSeconds });
    for (const update of updates ?? []) {
      if (!Number.isSafeInteger(update?.update_id)) continue;
      if (update.message) await messageHandler(update.message);
      else if (update.callback_query) await callbackQueryHandler(update.callback_query);
      offset = update.update_id + 1;
      await offsetStore.saveUpdateOffset(offset);
    }
    return (updates ?? []).length;
  }

  async function run() {
    let backoffMs = 1_000;
    while (!stopped) {
      try {
        await pollOnce();
        backoffMs = 1_000;
      } catch (error) {
        const unauthorized = error instanceof LocalTelegramApiError && error.kind === 'unauthorized';
        const webhookConflict = error instanceof WebhookConflictError;
        const rateLimited = error instanceof LocalTelegramApiError && error.kind === 'rate_limited';
        const diagnostic = formatPollingError(error);
        if (webhookConflict || unauthorized) {
          onError(diagnostic);
          error.diagnosticReported = true;
          throw error;
        }
        onError(`${diagnostic} Retrying with backoff.`);
        const retryAfterMs = rateLimited && error.retryAfterSeconds
          ? Math.min(error.retryAfterSeconds * 1_000, 2_147_000_000)
          : backoffMs;
        await wait(retryAfterMs);
        backoffMs = rateLimited ? 1_000 : Math.min(backoffMs * 2, maxBackoffMs);
      }
    }
  }

  return {
    pollOnce,
    run,
    stop() {
      stopped = true;
    },
    get offset() {
      return offset;
    },
  };
}
