import { getLocalDateParts, isTimeWithinWindow } from '../domain/timezone.js';
import { nowUtcIso } from '../validation.js';

/**
 * AT-MOST-ONCE Reminder Scheduling & Delivery Service (`tgcloud/lib/services/reminder-service.js`).
 *
 * Qoidalar:
 * 1. Har bir eslatma `dedupe_key` orqali DB da bir marta navbatga olinadi.
 * 2. Eskirgan lease (`status = 'processing' AND lease_expires_at <= now`) HECH QACHON
 *    qayta yuborilmaydi — `LEASE_EXPIRED_AMBIGUOUS` bilan `failed` qilinadi.
 * 3. Telegram API da faqat aniq `429` (`retry_after`) javobi (`attempt_count < max_attempts`)
 *    qayta urinishga (`pending`) o'tkaziladi.
 * 4. Noaniq timeout / tarmoq uzilishi / `5xx` holatlari `failed` (`TELEGRAM_TIMEOUT_AMBIGUOUS`)
 *    sifatida yopiladi (dublikat xabar yuborilmasligi uchun).
 * 5. Telegram `403` (bot bloklangan) foydalanuvchining barcha eslatmalarini o'chiradi.
 */

async function collectAllPages(fetchPage, pageSize, maxPages = 50) {
  const all = [];
  for (let page = 0; page < maxPages; page += 1) {
    const batch = await fetchPage({ limit: pageSize, offset: page * pageSize });
    all.push(...batch);
    if (batch.length < pageSize) break;
  }
  return all;
}

export function createReminderService({ repos, botApi, taskService, statsService, clock, idGenerator }) {
  async function formatReminderMessage(user, reminder) {
    if (reminder.reminder_type === 'weekly_summary') {
      const overview = await statsService.getOverview(user, { range: '7d' });
      return [
        `📊 GOALY AI — Haftalik hisobot (${reminder.scheduled_for_date})`,
        `Faol maqsadlar: ${overview.active_goals_count}`,
        `Yakunlangan maqsadlar: ${overview.completed_goals_count}`,
        `Joriy streak: ${overview.streak.current_days} kun (${overview.streak.done_days} to‘liq, ${overview.streak.partial_days} qisman)`,
      ].join('\n');
    }

    const today = await taskService.getTodayTasks(user, { date: reminder.scheduled_for_date });
    if (today.summary.total === 0) {
      return `👋 Salom, ${user.first_name}! Bugun uchun rejalashtirilgan vazifa yo‘q. Mini App orqali yangi maqsad qo‘shing.`;
    }
    return [
      `⏰ GOALY AI — Kunlik eslatma (${reminder.scheduled_for_date})`,
      `Bugungi vazifalar: ${today.summary.completed}/${today.summary.total} bajarilgan (${today.summary.remaining} ta qoldi).`,
    ].join('\n');
  }

  return {
    async scheduleDueDailyDigests({ windowMinutes = 15, limit = 200 } = {}) {
      const nowDate = clock.now();
      const nowIso = clock.nowUtcIso();
      const users = await collectAllPages(
        (page) => repos.users.listReminderEnabledUsers(page),
        limit,
      );
      let scheduled = 0;
      let duplicates = 0;

      for (const user of users) {
        const local = getLocalDateParts(nowDate, user.timezone);
        if (!isTimeWithinWindow(local.time, user.reminder_time_local, windowMinutes)) {
          continue;
        }
        const slotKey = user.reminder_time_local;
        const dedupeKey = `${user.id}:daily_digest:${local.date}:${slotKey}`;
        const res = await repos.reminders.enqueueDeduplicated({
          id: idGenerator.nextUuid(),
          user_id: user.id,
          goal_id: null,
          reminder_type: 'daily_digest',
          scheduled_for_date: local.date,
          slot_key: slotKey,
          dedupe_key: dedupeKey,
          max_attempts: 3,
          now: nowIso,
        });
        if (res.inserted) scheduled += 1;
        else duplicates += 1;
      }

      return { checked: users.length, scheduled, duplicates };
    },

    async scheduleDueWeeklySummaries({ windowMinutes = 15, limit = 200 } = {}) {
      const nowDate = clock.now();
      const nowIso = clock.nowUtcIso();
      const users = await collectAllPages(
        (page) => repos.users.listWeeklySummaryEnabledUsers(page),
        limit,
      );
      let scheduled = 0;
      let duplicates = 0;

      for (const user of users) {
        const local = getLocalDateParts(nowDate, user.timezone);
        if (local.weekday !== user.weekly_summary_weekday) {
          continue;
        }
        if (!isTimeWithinWindow(local.time, user.reminder_time_local, windowMinutes)) {
          continue;
        }
        const slotKey = `W${local.weekday}-${user.reminder_time_local}`;
        const dedupeKey = `${user.id}:weekly_summary:${local.date}:${slotKey}`;
        const res = await repos.reminders.enqueueDeduplicated({
          id: idGenerator.nextUuid(),
          user_id: user.id,
          goal_id: null,
          reminder_type: 'weekly_summary',
          scheduled_for_date: local.date,
          slot_key: slotKey,
          dedupe_key: dedupeKey,
          max_attempts: 3,
          now: nowIso,
        });
        if (res.inserted) scheduled += 1;
        else duplicates += 1;
      }

      return { checked: users.length, scheduled, duplicates };
    },

    async hasClaimablePending() {
      const rows = await repos.reminders.findClaimablePending(clock.nowUtcIso(), 1);
      return rows.length > 0;
    },

    async processPendingReminders({
      workerId = idGenerator.nextUuid(),
      batchSize = 10,
      leaseSeconds = 120,
    } = {}) {
      const nowIso = clock.nowUtcIso();

      // 1. Avval muddati o'tgan lease'larni AT-MOST-ONCE bo'yicha yopish
      const reaped = await repos.reminders.reapStaleLeasesAtomic(nowIso);

      // 2. Navbatdagi pending eslatmalarni olish
      const candidates = await repos.reminders.findClaimablePending(nowIso, batchSize);
      const summary = {
        reaped: reaped.length,
        claimed: 0,
        sent: 0,
        retried: 0,
        failed: 0,
        skipped: 0,
      };

      for (const item of candidates) {
        const claimNow = clock.now();
        const claimNowIso = nowUtcIso(claimNow);
        const leaseExpiresAt = nowUtcIso(new Date(claimNow.getTime() + leaseSeconds * 1000));

        const claimed = await repos.reminders.claimAtomic(item.id, {
          workerId,
          leaseExpiresAt,
          now: claimNowIso,
        });
        if (!claimed) continue;
        summary.claimed += 1;

        const user = await repos.users.findById(claimed.user_id);
        const disabled =
          !user ||
          (claimed.reminder_type === 'weekly_summary'
            ? !user.weekly_summary_enabled
            : !user.reminder_enabled);

        if (disabled) {
          await repos.reminders.markSkippedAtomic(claimed.id, {
            workerId,
            errorCode: 'USER_REMINDERS_DISABLED',
            errorMessage: 'Foydalanuvchi eslatmalarni o‘chirgan yoki topilmadi',
            now: clock.nowUtcIso(),
          });
          summary.skipped += 1;
          continue;
        }

        try {
          const text = await formatReminderMessage(user, claimed);
          const sentMsg = await botApi.sendMessage({
            chat_id: user.telegram_id,
            text,
          });
          await repos.reminders.markSentAtomic(claimed.id, {
            workerId,
            telegramMessageId:
              typeof sentMsg?.message_id === 'number' && sentMsg.message_id > 0
                ? sentMsg.message_id
                : null,
            now: clock.nowUtcIso(),
          });
          summary.sent += 1;
        } catch (err) {
          const classified = botApi.classifyError(err);
          const finishNow = clock.now();
          const finishIso = nowUtcIso(finishNow);

          if (classified.disableReminders) {
            await repos.users.disableAllReminders(user.id, finishIso);
          }

          if (classified.retryable && claimed.attempt_count < claimed.max_attempts) {
            const nextRetryAt = nowUtcIso(
              new Date(finishNow.getTime() + classified.retryAfterSeconds * 1000),
            );
            const retried = await repos.reminders.scheduleRetryAtomic(claimed.id, {
              workerId,
              nextRetryAt,
              errorCode: classified.errorCode,
              errorMessage: classified.message,
              now: finishIso,
            });
            if (retried) {
              summary.retried += 1;
              continue;
            }
          }

          await repos.reminders.markFailedAtomic(claimed.id, {
            workerId,
            errorCode: classified.errorCode,
            errorMessage: classified.message,
            now: finishIso,
          });
          summary.failed += 1;
        }
      }

      return summary;
    },
  };
}
