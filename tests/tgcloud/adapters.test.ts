import { describe, expect, it, vi } from 'vitest';
import {
  classifyTelegramError,
  createClockAdapter,
  createIdGenerator,
  createTgCloudAdapters,
  createTgCloudBotApiAdapter,
  createTgCloudDbAdapter,
  createTgCloudTasksAdapter,
  fromSqlBool,
  fromSqlJson,
  toSqlBool,
  toSqlJson,
} from '../../tgcloud/lib/adapters/index.js';
import { isValidUtcIsoTimestamp, isValidUuid } from '../../tgcloud/lib/validation.js';
import { createSqliteTestDbAdapter } from './helpers/sqlite-db-adapter.js';
import { BotApiError } from './helpers/tgcloud-sdk-harness.js';

describe('tgcloud/lib/adapters — SDK isolation & official limit guards', () => {
  it('fails loudly if uninjected cloud SDK proxies are invoked locally', async () => {
    const defaults = createTgCloudAdapters();
    await expect(defaults.db.get('SELECT 1')).rejects.toThrow(/unavailable locally/);
    await expect(defaults.botApi.sendMessage({ chat_id: 1, text: 'hi' })).rejects.toThrow(
      /unavailable locally/,
    );
    await expect(defaults.taskQueue.enqueue('sendReminder', {})).rejects.toThrow(
      /unavailable locally/,
    );
  });

  it('wraps raw SQL adapter and converts SQLite booleans/JSON accurately on real SQLite 3', async () => {
    const sqliteAdapter = createSqliteTestDbAdapter();
    try {
      const db = createTgCloudDbAdapter(sqliteAdapter);
      const now = '2026-12-24T12:00:00.000Z';
      const userId = '550e8400-e29b-41d4-a716-446655440000';

      const insertRes = await db.run(
        `INSERT INTO users (id, telegram_id, first_name, reminder_enabled, created_at, updated_at)
         VALUES (:id, :tgId, :name, :rem, :now, :now)
         RETURNING id, reminder_enabled`,
        { ':id': userId, ':tgId': 12345, ':name': 'Ali', ':rem': toSqlBool(true), ':now': now },
      );

      expect(insertRes.rowsAffected).toBe(1);
      expect(insertRes.rows).toHaveLength(1);
      expect(fromSqlBool(insertRes.rows[0]?.reminder_enabled)).toBe(true);

      const fetched = await db.get('SELECT * FROM users WHERE id = :id', { ':id': userId });
      expect(fetched?.telegram_id).toBe(12345);
      expect(await db.get('SELECT * FROM users WHERE id = :id', { ':id': 'missing' })).toBeNull();

      expect(toSqlJson({ a: 1 })).toBe('{"a":1}');
      expect(toSqlJson(null)).toBeNull();
      expect(fromSqlJson('{"a":1}')).toEqual({ a: 1 });
      expect(fromSqlJson(null, {})).toEqual({});
    } finally {
      sqliteAdapter.close();
    }
  });

  it('classifies Telegram Bot API errors strictly per AT-MOST-ONCE policy', () => {
    const rateLimited = classifyTelegramError(
      new BotApiError(429, 'Too Many Requests', { parameters: { retry_after: 12 } }),
    );
    expect(rateLimited).toMatchObject({
      kind: 'rate_limited',
      retryable: true,
      ambiguous: false,
      disableReminders: false,
      retryAfterSeconds: 12,
      errorCode: 'TELEGRAM_429',
    });

    const blocked = classifyTelegramError(new BotApiError(403, 'Forbidden: bot was blocked by the user'));
    expect(blocked).toMatchObject({
      kind: 'blocked',
      retryable: false,
      ambiguous: false,
      disableReminders: true,
      errorCode: 'TELEGRAM_403_BLOCKED',
    });

    const badRequest = classifyTelegramError(new BotApiError(400, 'Bad Request: chat not found'));
    expect(badRequest).toMatchObject({
      kind: 'client_error',
      retryable: false,
      disableReminders: false,
      errorCode: 'TELEGRAM_400',
    });

    const serverErr = classifyTelegramError(new BotApiError(502, 'Bad Gateway'));
    expect(serverErr).toMatchObject({
      kind: 'server_error',
      retryable: false,
      ambiguous: true,
      errorCode: 'TELEGRAM_502_AMBIGUOUS',
    });

    const timeout = classifyTelegramError(new Error('network timeout'));
    expect(timeout).toMatchObject({
      kind: 'ambiguous_timeout',
      retryable: false,
      ambiguous: true,
      errorCode: 'TELEGRAM_TIMEOUT_AMBIGUOUS',
    });

    const sendMock = vi.fn().mockResolvedValue({ message_id: 99 });
    const botApi = createTgCloudBotApiAdapter({ sendMessage: sendMock });
    expect(botApi.classifyError).toBe(classifyTelegramError);
  });

  it('enforces official tasks.enqueue limits (identifier, plain input, delay<=24h, unix sec, max 10/run)', async () => {
    const enqueueSpy = vi.fn().mockResolvedValue(undefined);
    const nowSec = 1798113600; // 2026-12-24T12:00:00Z
    const queue = createTgCloudTasksAdapter(
      { enqueue: enqueueSpy },
      { maxEnqueuesPerRun: 3, nowUnixSeconds: () => nowSec },
    );

    await expect(queue.enqueue('1bad', {})).rejects.toThrow(TypeError);
    await expect(queue.enqueue('sendReminder', [] as unknown as Record<string, unknown>)).rejects.toThrow(
      TypeError,
    );
    await expect(queue.enqueue('sendReminder', {}, { delay: 10, at: nowSec + 10 })).rejects.toThrow(
      TypeError,
    );
    await expect(queue.enqueue('sendReminder', {}, { delay: 86401 })).rejects.toThrow(RangeError);
    await expect(queue.enqueue('sendReminder', {}, { at: Date.now() })).rejects.toThrow(
      /AT_MILLISECONDS/,
    );
    await expect(queue.enqueue('sendReminder', {}, { at: nowSec + 86401 })).rejects.toThrow(
      RangeError,
    );

    await queue.enqueue('sendReminder', { a: 1 });
    await queue.enqueue('sendReminder', { a: 2 }, { delay: 60 });
    await queue.enqueue('sendReminder', { a: 3 }, { at: nowSec + 3600 });
    expect(queue.enqueuedCount).toBe(3);
    expect(enqueueSpy).toHaveBeenCalledTimes(3);

    // 4th enqueue exceeds per-run cap
    await expect(queue.enqueue('sendReminder', { a: 4 })).rejects.toThrow(RangeError);
  });

  it('provides canonical UTC clock and RFC 4122 UUID v4 generator adapters', () => {
    const clock = createClockAdapter(() => new Date('2026-12-24T12:34:56.789Z'));
    expect(clock.nowUtcIso()).toBe('2026-12-24T12:34:56.789Z');
    expect(isValidUtcIsoTimestamp(clock.nowUtcIso())).toBe(true);
    expect(clock.nowUnixSeconds()).toBe(Math.floor(Date.parse('2026-12-24T12:34:56.789Z') / 1000));

    const idGen = createIdGenerator();
    const id1 = idGen.nextUuid();
    const id2 = idGen.nextUuid();
    expect(isValidUuid(id1)).toBe(true);
    expect(isValidUuid(id2)).toBe(true);
    expect(id1).not.toBe(id2);
  });
});
