import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '../db/d1.js';
import { createReminderRepository, createUserRepository } from '../db/repositories.js';
import { createTestD1 } from '../db/d1.test-helper.js';
import { WorkerTelegramApiError, type TelegramBotApi } from '../telegram/bot-api.js';
import { runReminderCron } from './cron.js';

describe('Cloudflare Cron AT-MOST-ONCE Reminder Worker', () => {
  let db: D1Database;
  let close: () => void;

  beforeAll(async () => {
    const testDb = await createTestD1();
    db = testDb.db;
    close = testDb.close;
  });

  afterAll(() => close());

  it('deduplicates daily/weekly digests, retries 429, auto-disables 403, and reaps stale leases', async () => {
    const userRepo = createUserRepository(db);
    const reminderRepo = createReminderRepository(db);
    const nowIso = '2026-12-27T04:05:00.000Z'; // 09:05 Sunday in Asia/Tashkent (weekday 7)
    const nowDate = new Date(nowIso);

    const uOk = await userRepo.upsertFromTelegramUser({
      id: '00000000-0000-4000-8000-000000000801',
      telegram_id: 810001,
      first_name: 'Deliver',
      timezone: 'Asia/Tashkent',
      now: nowIso,
    });
    const uBlocked = await userRepo.upsertFromTelegramUser({
      id: '00000000-0000-4000-8000-000000000802',
      telegram_id: 810002,
      first_name: 'Blocked',
      timezone: 'Asia/Tashkent',
      now: nowIso,
    });
    const uRateLimited = await userRepo.upsertFromTelegramUser({
      id: '00000000-0000-4000-8000-000000000803',
      telegram_id: 810003,
      first_name: 'RateLimited',
      timezone: 'Asia/Tashkent',
      now: nowIso,
    });
    expect(uOk && uBlocked && uRateLimited).toBeTruthy();

    // Seed a stale processing lease from earlier (must be reaped as LEASE_EXPIRED_AMBIGUOUS, never re-sent)
    await reminderRepo.enqueueDeduplicated({
      id: '00000000-0000-4000-8000-000000000899',
      user_id: String(uOk!.id),
      reminder_type: 'daily_digest',
      scheduled_for_date: '2026-12-26',
      slot_key: '09:00',
      dedupe_key: `${String(uOk!.id)}:daily_digest:2026-12-26:09:00`,
      now: '2026-12-26T04:00:00.000Z',
    });
    await reminderRepo.claimAtomic('00000000-0000-4000-8000-000000000899', {
      workerId: 'dead-worker',
      leaseExpiresAt: '2026-12-26T04:02:00.000Z',
      now: '2026-12-26T04:00:00.000Z',
    });

    const sendMessage = vi.fn(async ({ chat_id }: { chat_id: number }) => {
      if (chat_id === 810002) {
        throw new WorkerTelegramApiError('Forbidden: bot was blocked', 403, 403);
      }
      if (chat_id === 810003) {
        throw new WorkerTelegramApiError('Too Many Requests', 429, 429, 30);
      }
      return { message_id: 500 + chat_id };
    });

    const botApi: TelegramBotApi = {
      sendMessage,
      answerCallbackQuery: vi.fn().mockResolvedValue(true),
      setMyCommands: vi.fn().mockResolvedValue(true),
      setChatMenuButton: vi.fn().mockResolvedValue(true),
    };

    // First cron tick at 09:05 Sunday -> schedules daily + weekly for all 3 users, processes all
    const first = await runReminderCron({ db, botApi, now: nowDate, miniAppUrl: 'https://goaly-ai.pages.dev' });
    expect(first.reaped).toBe(1);
    expect(first.dailyScheduled).toBe(3);
    expect(first.weeklyScheduled).toBe(3);
    expect(first.sent).toBe(2); // uOk daily + weekly
    expect(first.retried).toBe(2); // uRateLimited daily + weekly
    expect(first.failed).toBeGreaterThanOrEqual(1); // uBlocked daily (403 auto-disables weekly -> skipped!)

    // Stale lease must be marked failed with LEASE_EXPIRED_AMBIGUOUS
    const reapedRow = await reminderRepo.findById('00000000-0000-4000-8000-000000000899');
    expect(reapedRow).toMatchObject({ status: 'failed', error_code: 'LEASE_EXPIRED_AMBIGUOUS' });

    // Blocked user must have reminders disabled automatically
    const blockedUser = await userRepo.findById(String(uBlocked!.id));
    expect(blockedUser?.reminder_enabled).toBe(false);
    expect(blockedUser?.weekly_summary_enabled).toBe(false);

    // Second cron tick 1 minute later -> zero duplicate enqueues!
    const second = await runReminderCron({
      db,
      botApi,
      now: new Date('2026-12-27T04:06:00.000Z'),
      miniAppUrl: 'https://goaly-ai.pages.dev',
    });
    expect(second.dailyScheduled).toBe(0);
    expect(second.weeklyScheduled).toBe(0);
    expect(second.sent).toBe(0);
  });
});
