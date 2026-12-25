import { describe, expect, it, vi } from 'vitest';
import callbackQueryHandler, { createCallbackQueryHandler } from '../../tgcloud/handlers/callback_query.js';
import messageHandler, { createMessageHandler } from '../../tgcloud/handlers/message.js';
import {
  classifyTelegramError,
  createClockAdapter,
  createTgCloudDbAdapter,
} from '../../tgcloud/lib/adapters/index.js';
import { parseBotCommand } from '../../tgcloud/lib/bot/command-router.js';
import { createServices } from '../../tgcloud/lib/services/index.js';
import { createSqliteTestDbAdapter } from './helpers/sqlite-db-adapter.js';

function createHandlerTestEnv(miniAppUrl: string | null = null) {
  const sqlite = createSqliteTestDbAdapter();
  const sendMessage = vi.fn().mockResolvedValue({ message_id: 101 });
  const answerCallbackQuery = vi.fn().mockResolvedValue(true);
  const clock = createClockAdapter(() => new Date('2026-12-25T05:00:00.000Z'));

  const adapters = {
    db: createTgCloudDbAdapter(sqlite),
    botApi: { sendMessage, answerCallbackQuery, classifyError: classifyTelegramError },
    taskQueue: { enqueue: vi.fn().mockResolvedValue(undefined), enqueuedCount: 0 },
    clock,
  };

  return {
    sqlite,
    adapters,
    services: createServices(adapters),
    sendMessage,
    answerCallbackQuery,
    handleMessage: createMessageHandler(adapters, { miniAppUrl }),
    handleCallback: createCallbackQueryHandler(adapters, { miniAppUrl }),
  };
}

describe('tgcloud/handlers — thin Telegram Bot handlers (/start, /help, /app, callback_query)', () => {
  it('exports default async handlers compatible with Telegram Serverless runtime', () => {
    expect(typeof messageHandler).toBe('function');
    expect(typeof callbackQueryHandler).toBe('function');

    expect(parseBotCommand('/start')).toEqual({ command: '/start', args: '' });
    expect(parseBotCommand('/start@goaly_staging_bot ref_1')).toEqual({
      command: '/start',
      args: 'ref_1',
    });
    expect(parseBotCommand('/HELP')).toEqual({ command: '/help', args: '' });
    expect(parseBotCommand('/app')).toEqual({ command: '/app', args: '' });
    expect(parseBotCommand('salom')).toEqual({ command: null, args: 'salom' });
  });

  it('handles /start, /help, /app, and fallback messages using Phase 3 services', async () => {
    const env = createHandlerTestEnv();
    try {
      const from = { id: 50001, first_name: 'Abbos', username: 'abbos_ai', language_code: 'uz' };
      const chat = { id: 50001, type: 'private' };

      // /start creates/syncs user profile in SQLite and greets with today summary
      const startRes = await env.handleMessage({ chat, from, text: '/start' });
      expect(startRes.handled).toBe(true);
      expect(startRes.command).toBe('/start');
      expect(env.sendMessage).toHaveBeenCalledTimes(1);
      expect(env.sendMessage.mock.calls[0]?.[0]).toMatchObject({
        chat_id: 50001,
        text: expect.stringContaining('GOALY AI ga xush kelibsiz'),
      });

      const savedUser = await env.services.repos.users.findByTelegramId(50001);
      expect(savedUser?.first_name).toBe('Abbos');
      expect(savedUser?.timezone).toBe('Asia/Tashkent');

      // /help returns command guide
      const helpRes = await env.handleMessage({ chat, from, text: '/help@goaly_bot' });
      expect(helpRes.command).toBe('/help');
      expect(env.sendMessage.mock.calls[1]?.[0].text).toContain('Mavjud buyruqlar');

      // /app directs user to Mini App without hardcoding unconfigured URL
      const appRes = await env.handleMessage({ chat, from, text: '/app' });
      expect(appRes.command).toBe('/app');
      expect(env.sendMessage.mock.calls[2]?.[0].text).toContain('Mini App URL sozlanmagan');

      // Plain text fallback guides to /app and /help
      const fallbackRes = await env.handleMessage({ chat, from, text: 'hello' });
      expect(fallbackRes.command).toBe('fallback');
      expect(env.sendMessage.mock.calls[3]?.[0].text).toContain('/app');

      // Malformed/empty update ignored cleanly
      expect(await env.handleMessage(null)).toEqual({ ignored: true });
    } finally {
      env.sqlite.close();
    }
  });

  it('attaches web_app inline button when miniAppUrl is configured and handles callback_query actions', async () => {
    const env = createHandlerTestEnv('https://app999999.tgcloud.ai/');
    try {
      const from = { id: 50002, first_name: 'Dilshod', language_code: 'uz' };
      const chat = { id: 50002, type: 'private' };

      await env.handleMessage({ chat, from, text: '/app' });
      const markup = env.sendMessage.mock.calls[0]?.[0].reply_markup;
      expect(markup.inline_keyboard[0][0]).toEqual({
        text: '🚀 GOALY AI Mini App ni ochish',
        web_app: { url: 'https://app999999.tgcloud.ai/' },
      });

      // Create a goal for Dilshod via Phase 3 service, then press 'goaly:today' callback button
      const user = await env.services.repos.users.findByTelegramId(50002);
      await env.services.goals.createGoal(user!, {
        title: 'Kitob',
        goal_type: 'reading',
        metric_mode: 'cumulative',
        metric_direction: 'increase',
        unit: 'pages',
        start_value: 0,
        target_value: 200,
        start_date: '2026-12-25',
        deadline_date: '2027-01-25',
      });

      const cbRes = await env.handleCallback({
        id: 'cbq-1',
        from,
        message: { chat },
        data: 'goaly:today',
      });
      expect(cbRes).toMatchObject({ handled: true, action: 'goaly:today' });
      expect(env.answerCallbackQuery).toHaveBeenCalledWith({ callback_query_id: 'cbq-1' });
      expect(env.sendMessage.mock.calls[1]?.[0].text).toContain('Bugungi vazifalar');

      // Unknown callback action answers cleanly without crashing
      const unknownCb = await env.handleCallback({
        id: 'cbq-2',
        from,
        message: { chat },
        data: 'other:action',
      });
      expect(unknownCb).toMatchObject({ handled: true, action: 'unknown' });
      expect(env.answerCallbackQuery).toHaveBeenLastCalledWith({
        callback_query_id: 'cbq-2',
        text: 'Noma‘lum amal',
      });
    } finally {
      env.sqlite.close();
    }
  });
});
