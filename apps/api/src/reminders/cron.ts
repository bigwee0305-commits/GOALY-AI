import { APP_NAME } from '@goaly/shared';
import { toPublicUser } from '../auth/middleware.js';
import type { D1Database, D1Row } from '../db/d1.js';
import { createReminderRepository, createUserRepository } from '../db/repositories.js';
import { getLocalDateParts, isTimeWithinWindow } from '../domain/timezone.js';
import { buildStatsOverview } from '../routes/stats.js';
import { buildTodayTasksResponse } from '../routes/tasks.js';
import { WorkerTelegramApiError, type TelegramBotApi } from '../telegram/bot-api.js';

export interface ReminderCronSummary {
  dailyScheduled: number;
  weeklyScheduled: number;
  reaped: number;
  claimed: number;
  sent: number;
  retried: number;
  failed: number;
  skipped: number;
}

async function collectAllPages(
  fetchPage: (page: { limit: number; offset: number }) => Promise<D1Row[]>,
  pageSize = 200,
  maxPages = 50,
): Promise<D1Row[]> {
  const all: D1Row[] = [];
  for (let page = 0; page < maxPages; page += 1) {
    const batch = await fetchPage({ limit: pageSize, offset: page * pageSize });
    all.push(...batch);
    if (batch.length < pageSize) break;
  }
  return all;
}

/**
 * AT-MOST-ONCE Cron Reminder Runner for Cloudflare Workers + D1:
 * - Enqueues due daily digests & weekly summaries deduplicated by `dedupe_key`.
 * - Reaps expired `processing` leases as `failed` (`LEASE_EXPIRED_AMBIGUOUS`) — never re-sent.
 * - Retries ONLY explicit Telegram 429 rate limits within `max_attempts`.
 * - Auto-disables reminders on Telegram 403 (bot blocked by user).
 * - Marks ambiguous network/5xx errors as `failed` without retry (no duplicate Telegram spam).
 */
export async function runReminderCron(deps: {
  db: D1Database;
  botApi: TelegramBotApi;
  now?: Date;
  windowMinutes?: number;
  batchSize?: number;
  leaseSeconds?: number;
  miniAppUrl?: string | null;
}): Promise<ReminderCronSummary> {
  const now = deps.now ?? new Date();
  const nowIso = now.toISOString();
  const windowMinutes = deps.windowMinutes ?? 15;
  const batchSize = deps.batchSize ?? 20;
  const leaseSeconds = deps.leaseSeconds ?? 120;

  const userRepo = createUserRepository(deps.db);
  const reminderRepo = createReminderRepository(deps.db);

  const summary: ReminderCronSummary = {
    dailyScheduled: 0,
    weeklyScheduled: 0,
    reaped: 0,
    claimed: 0,
    sent: 0,
    retried: 0,
    failed: 0,
    skipped: 0,
  };

  // 1. Enqueue due daily digests
  const dailyUsers = await collectAllPages((page) => userRepo.listReminderEnabledUsers(page));
  for (const row of dailyUsers) {
    const user = toPublicUser(row);
    const local = getLocalDateParts(now, user.timezone);
    if (!isTimeWithinWindow(local.time, user.reminder_time_local, windowMinutes)) continue;
    const dedupeKey = `${user.id}:daily_digest:${local.date}:${user.reminder_time_local}`;
    const res = await reminderRepo.enqueueDeduplicated({
      id: crypto.randomUUID(),
      user_id: user.id,
      goal_id: null,
      reminder_type: 'daily_digest',
      scheduled_for_date: local.date,
      slot_key: user.reminder_time_local,
      dedupe_key: dedupeKey,
      max_attempts: 3,
      now: nowIso,
    });
    if (res.inserted) summary.dailyScheduled += 1;
  }

  // 2. Enqueue due weekly summaries
  const weeklyUsers = await collectAllPages((page) => userRepo.listWeeklySummaryEnabledUsers(page));
  for (const row of weeklyUsers) {
    const user = toPublicUser(row);
    const local = getLocalDateParts(now, user.timezone);
    if (local.weekday !== user.weekly_summary_weekday) continue;
    if (!isTimeWithinWindow(local.time, user.reminder_time_local, windowMinutes)) continue;
    const slotKey = `W${local.weekday}-${user.reminder_time_local}`;
    const dedupeKey = `${user.id}:weekly_summary:${local.date}:${slotKey}`;
    const res = await reminderRepo.enqueueDeduplicated({
      id: crypto.randomUUID(),
      user_id: user.id,
      goal_id: null,
      reminder_type: 'weekly_summary',
      scheduled_for_date: local.date,
      slot_key: slotKey,
      dedupe_key: dedupeKey,
      max_attempts: 3,
      now: nowIso,
    });
    if (res.inserted) summary.weeklyScheduled += 1;
  }

  // 3. Reap stale processing leases (AT-MOST-ONCE)
  const reaped = await reminderRepo.reapStaleLeasesAtomic(nowIso);
  summary.reaped = reaped.length;

  // 4. Process claimable pending deliveries
  const workerId = crypto.randomUUID();
  const candidates = await reminderRepo.findClaimablePending(nowIso, batchSize);
  const leaseExpiresAt = new Date(now.getTime() + leaseSeconds * 1000).toISOString();

  for (const item of candidates) {
    const id = String(item.id);
    const claimed = await reminderRepo.claimAtomic(id, {
      workerId,
      leaseExpiresAt,
      now: nowIso,
    });
    if (!claimed) continue;
    summary.claimed += 1;

    const userRow = await userRepo.findById(String(claimed.user_id));
    if (!userRow) {
      await reminderRepo.markSkippedAtomic(id, {
        workerId,
        errorCode: 'USER_NOT_FOUND',
        now: nowIso,
      });
      summary.skipped += 1;
      continue;
    }

    const user = toPublicUser(userRow);
    const reminderType = String(claimed.reminder_type);
    const disabled =
      (reminderType === 'weekly_summary' && !user.weekly_summary_enabled) ||
      (reminderType !== 'weekly_summary' && !user.reminder_enabled);
    if (disabled) {
      await reminderRepo.markSkippedAtomic(id, {
        workerId,
        errorCode: 'USER_DISABLED',
        now: nowIso,
      });
      summary.skipped += 1;
      continue;
    }

    let text: string;
    const scheduledDate = String(claimed.scheduled_for_date);
    if (reminderType === 'weekly_summary') {
      const overview = await buildStatsOverview(deps.db, user, '7d', now);
      text = [
        `📊 ${APP_NAME} — Haftalik hisobot (${scheduledDate})`,
        '',
        `🎯 Faol maqsadlar: ${overview.active_goals_count} · Yakunlangan: ${overview.completed_goals_count}`,
        `🔥 Joriy seriya: ${overview.streak.current_days} kun (eng uzun: ${overview.streak.longest_days} kun)`,
        `✅ To‘liq kunlar: ${overview.streak.done_days} · Qisman: ${overview.streak.partial_days}`,
      ].join('\n');
    } else {
      const today = await buildTodayTasksResponse(deps.db, user, { date: scheduledDate, now });
      text =
        today.summary.total === 0
          ? `👋 Salom, ${user.first_name}! Bugun uchun rejalashtirilgan vazifa yo‘q. Mini App orqali yangi maqsad qo‘shing.`
          : [
              `⏰ ${APP_NAME} — Kunlik eslatma (${scheduledDate})`,
              `Bugungi vazifalar: ${today.summary.completed}/${today.summary.total} bajarilgan (${today.summary.remaining} ta qoldi).`,
              '',
              'Tezkor belgilash uchun /today yuboring yoki Mini App’ni oching.',
            ].join('\n');
    }

    const replyMarkup =
      deps.miniAppUrl && /^https:\/\/[^\s]+$/i.test(deps.miniAppUrl)
        ? {
            inline_keyboard: [
              [{ text: `🚀 ${APP_NAME} Mini App ni ochish`, web_app: { url: deps.miniAppUrl } }],
              [{ text: '📋 Bugungi vazifalar', callback_data: 'goaly:today' }],
            ],
          }
        : {
            inline_keyboard: [[{ text: '📋 Bugungi vazifalar', callback_data: 'goaly:today' }]],
          };

    try {
      const sent = await deps.botApi.sendMessage({
        chat_id: user.telegram_id,
        text,
        reply_markup: replyMarkup,
      });
      await reminderRepo.markSentAtomic(id, {
        workerId,
        telegramMessageId: sent?.message_id ?? null,
        now: nowIso,
      });
      summary.sent += 1;
    } catch (err) {
      const isApiErr = err instanceof WorkerTelegramApiError;
      const code = isApiErr ? err.errorCode : null;

      if (isApiErr && code === 429 && Number(claimed.attempt_count) < Number(claimed.max_attempts)) {
        const retrySec = err.retryAfterSeconds || 10;
        const nextRetryAt = new Date(now.getTime() + retrySec * 1000).toISOString();
        await reminderRepo.scheduleRetryAtomic(id, {
          workerId,
          nextRetryAt,
          errorCode: 'TELEGRAM_429',
          errorMessage: err.message.slice(0, 255),
          now: nowIso,
        });
        summary.retried += 1;
        continue;
      }

      if (code === 403) {
        await userRepo.disableAllReminders(user.id, nowIso);
        await reminderRepo.markFailedAtomic(id, {
          workerId,
          errorCode: 'TELEGRAM_403_BLOCKED',
          errorMessage: 'User blocked the bot; reminders disabled.',
          now: nowIso,
        });
        summary.failed += 1;
        continue;
      }

      await reminderRepo.markFailedAtomic(id, {
        workerId,
        errorCode: code ? `TELEGRAM_${code}_AMBIGUOUS` : 'TELEGRAM_TIMEOUT_AMBIGUOUS',
        errorMessage: (err instanceof Error ? err.message : 'Delivery outcome unknown').slice(0, 255),
        now: nowIso,
      });
      summary.failed += 1;
    }
  }

  return summary;
}
