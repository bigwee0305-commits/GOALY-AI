import { describe, expect, it, vi } from 'vitest';
import callbackQueryHandler, { createCallbackQueryHandler } from '../../tgcloud/handlers/callback_query.js';
import messageHandler, { createMessageHandler } from '../../tgcloud/handlers/message.js';
import {
  classifyTelegramError,
  createClockAdapter,
  createTgCloudDbAdapter,
} from '../../tgcloud/lib/adapters/index.js';
import { BOT_COMMANDS, parseBotCommand } from '../../tgcloud/lib/bot/command-router.js';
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

  it('supports /today, /goals, /stats, /settings, 1-tap task check-in, and reminder toggles', async () => {
    const env = createHandlerTestEnv('https://app999999.tgcloud.ai/');
    try {
      expect(BOT_COMMANDS.map((cmd) => cmd.command)).toEqual([
        'start',
        'app',
        'today',
        'goals',
        'stats',
        'settings',
        'help',
      ]);

      const from = { id: 50003, first_name: 'Sardor', language_code: 'uz' };
      const otherFrom = { id: 50004, first_name: 'Aziz', language_code: 'uz' };
      const chat = { id: 50003, type: 'private' };

      await env.handleMessage({ chat, from, text: '/start' });
      const user = await env.services.repos.users.findByTelegramId(50003);

      // Create reading goal (auto_plan creates daily cumulative task) + measurement goal
      const createdReading = await env.services.goals.createGoal(user!, {
        title: 'Kitob o‘qish',
        goal_type: 'reading',
        metric_mode: 'cumulative',
        metric_direction: 'increase',
        unit: 'pages',
        start_value: 0,
        target_value: 200,
        start_date: '2026-12-25',
        deadline_date: '2027-01-14',
        auto_plan: true,
      });
      const readingTask = createdReading.tasks[0]!;

      const createdWeight = await env.services.goals.createGoal(user!, {
        title: 'Vazn nazorati',
        goal_type: 'weight',
        metric_mode: 'measurement',
        metric_direction: 'decrease',
        unit: 'kg',
        start_value: 82,
        target_value: 76,
        start_date: '2026-12-25',
        deadline_date: '2027-03-01',
        auto_plan: false,
      });
      const weightTask = (
        await env.services.tasks.createTask(user!, {
          goal_id: createdWeight.goal.id,
          title: 'Ertalabki vazn o‘lchovi',
          recurrence_type: 'daily',
          progress_mode: 'measurement',
          unit: 'kg',
        })
      ).task;

      // /goals displays active goals with progress bar
      const goalsRes = await env.handleMessage({ chat, from, text: '/goals' });
      expect(goalsRes).toMatchObject({ handled: true, command: '/goals' });
      const goalsText = env.sendMessage.mock.calls.at(-1)?.[0].text;
      expect(goalsText).toContain('Faol maqsadlar (2 ta)');
      expect(goalsText).toContain('Kitob o‘qish');

      // /today includes quick-complete button for cumulative reading task (not measurement task)
      const todayRes = await env.handleMessage({ chat, from, text: '/today' });
      expect(todayRes).toMatchObject({ handled: true, command: '/today' });
      const todayMarkup = env.sendMessage.mock.calls.at(-1)?.[0].reply_markup;
      const flatCallbacks = todayMarkup.inline_keyboard
        .flat()
        .map((btn: { callback_data?: string }) => btn.callback_data);
      expect(flatCallbacks).toContain(`goaly:done:${readingTask.id}`);
      expect(flatCallbacks).not.toContain(`goaly:done:${weightTask.id}`);

      // Cross-user isolation: another Telegram user cannot complete Sardor's task
      const crossUserRes = await env.handleCallback({
        id: 'cbq-cross',
        from: otherFrom,
        message: { chat: { id: 50004, type: 'private' } },
        data: `goaly:done:${readingTask.id}`,
      });
      expect(crossUserRes).toMatchObject({ handled: true, action: 'goaly:done:not_found' });

      // 1-tap check-in for readingTask succeeds and updates goal progress
      const doneRes = await env.handleCallback({
        id: 'cbq-done',
        from,
        message: { chat },
        data: `goaly:done:${readingTask.id}`,
      });
      expect(doneRes).toMatchObject({ handled: true, action: 'goaly:done', task_id: readingTask.id });
      expect(env.sendMessage.mock.calls.at(-1)?.[0].text).toContain('bajarildi');

      // Second press on the same task does not create a duplicate check-in
      const duplicateRes = await env.handleCallback({
        id: 'cbq-done-2',
        from,
        message: { chat },
        data: `goaly:done:${readingTask.id}`,
      });
      expect(duplicateRes).toMatchObject({ handled: true, action: 'goaly:done:already_done' });

      // Measurement task guides user to Mini App instead of fabricating a value
      const measureRes = await env.handleCallback({
        id: 'cbq-measure',
        from,
        message: { chat },
        data: `goaly:done:${weightTask.id}`,
      });
      expect(measureRes).toMatchObject({ handled: true, action: 'goaly:done:needs_input' });

      // /stats reports live streak and goal metrics
      const statsRes = await env.handleMessage({ chat, from, text: '/stats' });
      expect(statsRes).toMatchObject({ handled: true, command: '/stats' });
      expect(env.sendMessage.mock.calls.at(-1)?.[0].text).toContain('Statistika (so‘nggi 7 kun)');
      expect(env.sendMessage.mock.calls.at(-1)?.[0].text).toContain('Joriy seriya: 1 kun');

      // /settings + inline reminder & weekly summary toggles persist to SQLite
      const settingsRes = await env.handleMessage({ chat, from, text: '/settings' });
      expect(settingsRes).toMatchObject({ handled: true, command: '/settings' });

      const toggleReminderRes = await env.handleCallback({
        id: 'cbq-rem',
        from,
        message: { chat },
        data: 'goaly:toggle_reminder',
      });
      expect(toggleReminderRes).toMatchObject({ handled: true, action: 'goaly:toggle_reminder' });

      const toggleWeeklyRes = await env.handleCallback({
        id: 'cbq-week',
        from,
        message: { chat },
        data: 'goaly:toggle_weekly',
      });
      expect(toggleWeeklyRes).toMatchObject({ handled: true, action: 'goaly:toggle_weekly' });

      const updatedUser = await env.services.repos.users.findByTelegramId(50003);
      expect(updatedUser?.reminder_enabled).toBe(false);
      expect(updatedUser?.weekly_summary_enabled).toBe(false);
    } finally {
      env.sqlite.close();
    }
  });
});
