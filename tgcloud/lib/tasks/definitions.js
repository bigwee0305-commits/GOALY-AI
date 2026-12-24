/**
 * Background task ta'riflari (`tgcloud/lib/tasks/definitions.js`).
 *
 * Rasmiy qoidalar (tgcloud-sdk.md): task at-most-once ishlaydi, avtomatik retry yo'q;
 * davom ettirish uchun task o'zini `tasks.enqueue` bilan qayta navbatga qo'yadi va
 * progressni `input` da (hamda DB da) saqlaydi; bitta ishga tushishda <= 10 enqueue.
 * Biznes logika Phase 3 `services.reminders` ichida.
 */

export const REMINDER_WORKER_TASK = 'reminderWorker';
export const WORKER_BATCH_SIZE = 10;
export const MAX_WORKER_CHAIN = 20;
export const WORKER_CHAIN_DELAY_SECONDS = 1;

export const taskDefinitions = Object.freeze({
  /**
   * Cron (`*вЂ‹/5 * * * *`, UTC) orqali ishga tushadi: har bir foydalanuvchining lokal vaqtiga mos
   * kunlik/haftalik eslatmalarni dedupe bilan navbatga oladi va workerni ishga tushiradi.
   */
  reminderDispatcher: async ({ services }) => {
    const daily = await services.reminders.scheduleDueDailyDigests();
    const weekly = await services.reminders.scheduleDueWeeklySummaries();
    await services.adapters.taskQueue.enqueue(REMINDER_WORKER_TASK, { chain: 0 });
    return { daily, weekly };
  },

  /**
   * Navbatdagi eslatmalarni AT-MOST-ONCE qoidasi bilan yuboradi. Agar to'liq batch ishlangan va
   * hali claim qilinadigan yozuvlar qolgan bo'lsa, o'zini qayta navbatga qo'yadi (chegaralangan zanjir).
   */
  reminderWorker: async ({ input, services }) => {
    const chain = Number.isInteger(input.chain) && input.chain >= 0 ? input.chain : 0;
    const summary = await services.reminders.processPendingReminders({
      batchSize: WORKER_BATCH_SIZE,
    });

    let continued = false;
    if (
      summary.claimed >= WORKER_BATCH_SIZE &&
      chain + 1 < MAX_WORKER_CHAIN &&
      (await services.reminders.hasClaimablePending())
    ) {
      await services.adapters.taskQueue.enqueue(
        REMINDER_WORKER_TASK,
        { chain: chain + 1 },
        { delay: WORKER_CHAIN_DELAY_SECONDS },
      );
      continued = true;
    }

    return { ...summary, chain, continued };
  },
});

export const TASK_NAMES = Object.freeze(Object.keys(taskDefinitions));

