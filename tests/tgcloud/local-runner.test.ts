import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readLocalBotConfig } from '../../tools/local-bot/config.js';
import { createLocalRunner, syncLocalBotMenu } from '../../tools/local-bot/runner.mjs';
import { createLongPollingRunner, formatPollingError } from '../../tools/local-bot/polling.js';
import { createLocalSqliteDbAdapter } from '../../tools/local-bot/sqlite-db.js';
import {
  createLocalTelegramApi,
  LocalTelegramApiError,
  WebhookConflictError,
} from '../../tools/local-bot/telegram-api.js';

const temporaryDirectories: string[] = [];

function temporaryDatabasePath() {
  const directory = mkdtempSync(join(tmpdir(), 'goaly-local-bot-'));
  temporaryDirectories.push(directory);
  return join(directory, 'bot.sqlite');
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

function jsonResponse(body: unknown, status = 200) {
  return { status, ok: status >= 200 && status < 300, json: async () => body } as Response;
}

describe('local bot configuration', () => {
  it('requires a token without including any token value in configuration errors', () => {
    expect(() => readLocalBotConfig({})).toThrow('GOALY_LOCAL_BOT_TOKEN is required');
    expect(readLocalBotConfig({ GOALY_LOCAL_BOT_TOKEN: 'local-test-only' }).miniAppUrl).toBeNull();
  });

  it('accepts an optional HTTPS Mini App URL and rejects unsafe URLs', () => {
    expect(readLocalBotConfig({
      GOALY_LOCAL_BOT_TOKEN: 'local-test-only',
      MINI_APP_URL: 'https://example.com/app',
    })).toMatchObject({ miniAppUrl: 'https://example.com/app', dbPath: '.local/goaly-bot.sqlite' });
    expect(() => readLocalBotConfig({
      GOALY_LOCAL_BOT_TOKEN: 'local-test-only', MINI_APP_URL: 'http://example.test',
    })).toThrow('valid HTTPS URL');
  });
});

describe('local Telegram API adapter', () => {
  it('supports getUpdates, sendMessage, and answerCallbackQuery with built-in fetch shape', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ ok: true, result: [] }))
      .mockResolvedValueOnce(jsonResponse({ ok: true, result: { message_id: 1 } }))
      .mockResolvedValueOnce(jsonResponse({ ok: true, result: true }));
    const api = createLocalTelegramApi('local-test-only', fetchImpl as typeof fetch);
    await expect(api.getUpdates({ offset: 7 })).resolves.toEqual([]);
    await expect(api.sendMessage({ chat_id: 2, text: 'test' })).resolves.toMatchObject({ message_id: 1 });
    await expect(api.answerCallbackQuery({ callback_query_id: 'cb-1' })).resolves.toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('syncs bot slash commands and optional WebApp menu button without crashing on errors', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ ok: true, result: true }))
      .mockResolvedValueOnce(jsonResponse({ ok: true, result: true }));
    const api = createLocalTelegramApi('local-test-only', fetchImpl as typeof fetch);
    const onError = vi.fn();

    await syncLocalBotMenu(api, 'https://example.com/app', { onError });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(String(fetchImpl.mock.calls[0]?.[0])).toContain('/setMyCommands');
    expect(String(fetchImpl.mock.calls[1]?.[0])).toContain('/setChatMenuButton');
    expect(onError).not.toHaveBeenCalled();

    const failingApi = {
      setMyCommands: vi.fn().mockRejectedValue(new Error('rate limited')),
      setChatMenuButton: vi.fn(),
    };
    await syncLocalBotMenu(failingApi as never, null, { onError });
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('turns an active-webhook 409 into a clear stop condition without deleting it', async () => {
    const api = createLocalTelegramApi('local-test-only', vi.fn().mockResolvedValue(
      jsonResponse({ ok: false, error_code: 409, description: 'Conflict: webhook active' }, 409),
    ) as typeof fetch);
    await expect(api.getUpdates()).rejects.toMatchObject({
      name: 'WebhookConflictError', httpStatus: 409, errorCode: 409,
      description: 'Conflict: webhook active',
    });
  });

  it('classifies 401 and redacts tokens, URLs, and authorization data from diagnostics', async () => {
    const token = 'local-test-only-secret';
    const api = createLocalTelegramApi(token, vi.fn().mockResolvedValue(
      jsonResponse({
        ok: false,
        error_code: 401,
        description: `Unauthorized ${token}; Authorization: Bearer private-value; https://api.telegram.org/bot${token}/getUpdates`,
      }, 401),
    ) as typeof fetch);
    let caught: unknown;
    try { await api.getUpdates(); } catch (error) { caught = error; }
    expect(caught).toBeInstanceOf(LocalTelegramApiError);
    expect(caught).toMatchObject({ kind: 'unauthorized', httpStatus: 401, errorCode: 401 });
    const diagnostic = formatPollingError(caught);
    expect(diagnostic).toContain('HTTP status 401');
    expect(diagnostic).toContain('Telegram error_code 401');
    expect(diagnostic).toContain('description: Unauthorized [REDACTED]');
    expect(diagnostic).not.toContain(token);
    expect(diagnostic).not.toContain('api.telegram.org');
    expect(diagnostic).not.toContain('private-value');
  });

  it('classifies rate limits and reports the retry delay without request details', async () => {
    const api = createLocalTelegramApi('local-test-only', vi.fn().mockResolvedValue(
      jsonResponse({ ok: false, error_code: 429, description: 'Too Many Requests', parameters: { retry_after: 7 } }, 429),
    ) as typeof fetch);
    await expect(api.getUpdates()).rejects.toMatchObject({
      kind: 'rate_limited', httpStatus: 429, errorCode: 429, retryAfterSeconds: 7,
    });
    let caught: unknown;
    try { await api.getUpdates(); } catch (error) { caught = error; }
    expect(formatPollingError(caught)).toContain('retry_after 7s');
  });

  it('classifies network failures without logging the underlying fetch error', async () => {
    const api = createLocalTelegramApi('local-test-only', vi.fn().mockRejectedValue(
      new Error('request failed with a secret URL'),
    ) as typeof fetch);
    let caught: unknown;
    try { await api.getUpdates(); } catch (error) { caught = error; }
    expect(caught).toMatchObject({ kind: 'network', httpStatus: null, errorCode: null });
    expect(formatPollingError(caught)).toBe('Telegram Bot API network error; no HTTP response was received.');
  });
});

describe('persistent SQLite and update offset handling', () => {
  it('persists update offsets and dispatches message and callback handlers across runner restarts', async () => {
    const dbPath = temporaryDatabasePath();
    let getUpdatesCalls = 0;
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const method = new URL(String(input)).pathname.split('/').at(-1);
      if (method === 'getUpdates') {
        getUpdatesCalls += 1;
        const payload = getUpdatesCalls === 1
          ? [
              { update_id: 20, message: { chat: { id: 7001 }, from: { id: 7001, first_name: 'Local' }, text: '/start' } },
              { update_id: 21, callback_query: { id: 'cb-local', from: { id: 7001, first_name: 'Local' }, data: 'goaly:help' } },
            ]
          : [];
        return jsonResponse({ ok: true, result: payload });
      }
      if (method === 'sendMessage') return jsonResponse({ ok: true, result: { message_id: 9 } });
      if (method === 'answerCallbackQuery') return jsonResponse({ ok: true, result: true });
      throw new Error('Unexpected test request');
    }) as typeof fetch;

    const first = createLocalRunner({ token: 'local-test-only', miniAppUrl: null, dbPath }, { fetchImpl });
    try {
      await first.poller.pollOnce();
      expect(first.poller.offset).toBe(22);
    } finally {
      first.db.close();
    }

    const second = createLocalRunner({ token: 'local-test-only', miniAppUrl: null, dbPath }, { fetchImpl });
    try {
      await second.poller.pollOnce();
      expect(second.poller.offset).toBe(22);
      expect(getUpdatesCalls).toBe(2);
    } finally {
      second.db.close();
    }

    const verifyDb = createLocalSqliteDbAdapter(dbPath);
    await expect(verifyDb.get('SELECT first_name FROM users WHERE telegram_id = :id', { ':id': 7001 }))
      .resolves.toMatchObject({ first_name: 'Local' });
    await expect(verifyDb.loadUpdateOffset()).resolves.toBe(22);
    verifyDb.close();
  });

  it('does not advance the persisted offset when an update handler fails', async () => {
    const offsetStore = { loadUpdateOffset: vi.fn().mockResolvedValue(4), saveUpdateOffset: vi.fn() };
    const runner = createLongPollingRunner({
      api: { getUpdates: async () => [{ update_id: 4, message: {} }] },
      messageHandler: async () => { throw new Error('handler failed'); },
      callbackQueryHandler: vi.fn(),
      offsetStore,
      wait: async () => undefined,
    });
    await expect(runner.pollOnce()).rejects.toThrow('handler failed');
    expect(offsetStore.saveUpdateOffset).not.toHaveBeenCalled();
  });

  it('backs off after a polling error and reports only a safe generic message', async () => {
    const wait = vi.fn();
    const onError = vi.fn();
    let calls = 0;
    const runner = createLongPollingRunner({
      api: { getUpdates: async () => { calls += 1; if (calls === 1) throw new LocalTelegramApiError({ kind: 'network' }); return []; } },
      messageHandler: vi.fn(),
      callbackQueryHandler: vi.fn(),
      offsetStore: { loadUpdateOffset: async () => 0, saveUpdateOffset: vi.fn() },
      wait: async (milliseconds) => { wait(milliseconds); runner.stop(); },
      onError,
    });
    await runner.run();
    expect(wait).toHaveBeenCalledWith(1_000);
    expect(onError).toHaveBeenCalledWith('Telegram Bot API network error; no HTTP response was received. Retrying with backoff.');
  });

  it('stops on 401 and waits retry_after seconds on 429', async () => {
    const unauthorizedReport = vi.fn();
    const unauthorizedRunner = createLongPollingRunner({
      api: { getUpdates: async () => { throw new LocalTelegramApiError({ kind: 'unauthorized', httpStatus: 401, errorCode: 401, description: 'Unauthorized' }); } },
      messageHandler: vi.fn(), callbackQueryHandler: vi.fn(),
      offsetStore: { loadUpdateOffset: async () => 0, saveUpdateOffset: vi.fn() },
      onError: unauthorizedReport,
    });
    await expect(unauthorizedRunner.run()).rejects.toMatchObject({ diagnosticReported: true });
    expect(unauthorizedReport.mock.calls[0]?.[0]).toContain('authentication failed');

    const wait = vi.fn();
    const rateLimitError = new LocalTelegramApiError({
      kind: 'rate_limited', httpStatus: 429, errorCode: 429, description: 'Slow down', retryAfterSeconds: 7,
    });
    let calls = 0;
    const rateLimitedRunner = createLongPollingRunner({
      api: { getUpdates: async () => { calls += 1; if (calls === 1) throw rateLimitError; return []; } },
      messageHandler: vi.fn(), callbackQueryHandler: vi.fn(),
      offsetStore: { loadUpdateOffset: async () => 0, saveUpdateOffset: vi.fn() },
      wait: async (ms) => { wait(ms); rateLimitedRunner.stop(); },
    });
    await rateLimitedRunner.run();
    expect(wait).toHaveBeenCalledWith(7_000);
  });

  it('stops on webhook conflict with a sanitized diagnostic and no retry', async () => {
    const onError = vi.fn();
    const wait = vi.fn();
    const runner = createLongPollingRunner({
      api: { getUpdates: async () => { throw new WebhookConflictError({
        httpStatus: 409,
        errorCode: 409,
        description: 'Conflict at https://api.telegram.org/botsecret/getUpdates',
        secret: 'secret',
      }); } },
      messageHandler: vi.fn(), callbackQueryHandler: vi.fn(),
      offsetStore: { loadUpdateOffset: async () => 0, saveUpdateOffset: vi.fn() },
      onError,
      wait,
    });
    await expect(runner.run()).rejects.toMatchObject({ diagnosticReported: true });
    expect(onError.mock.calls[0]?.[0]).toContain('webhook conflict');
    expect(onError.mock.calls[0]?.[0]).toContain('HTTP status 409');
    expect(onError.mock.calls[0]?.[0]).toContain('Telegram error_code 409');
    expect(onError.mock.calls[0]?.[0]).not.toContain('secret');
    expect(wait).not.toHaveBeenCalled();
  });
});
