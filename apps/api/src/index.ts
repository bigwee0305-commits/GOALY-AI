import { app } from './app.js';
import { getD1Database } from './db/d1.js';
import type { AppBindings } from './env.js';
import { runReminderCron } from './reminders/cron.js';
import { createWorkerTelegramApi } from './telegram/bot-api.js';

export default {
  fetch(request: Request, env: AppBindings, ctx: ExecutionContext): Promise<Response> | Response {
    return app.fetch(request, env, ctx);
  },

  async scheduled(_controller: ScheduledController, env: AppBindings, ctx: ExecutionContext): Promise<void> {
    if (!env.DB || !env.BOT_TOKEN) {
      console.log(
        JSON.stringify({
          message: 'cron_skipped_unconfigured',
          hasDb: Boolean(env.DB),
          hasBotToken: Boolean(env.BOT_TOKEN),
        }),
      );
      return;
    }

    ctx.waitUntil(
      runReminderCron({
        db: getD1Database(env),
        botApi: createWorkerTelegramApi(env.BOT_TOKEN, env.TELEGRAM_FETCH ?? fetch),
        miniAppUrl: env.MINI_APP_URL ?? null,
      })
        .then((summary) => {
          console.log(JSON.stringify({ message: 'cron_reminders_completed', ...summary }));
        })
        .catch((error) => {
          console.error(
            JSON.stringify({
              message: 'cron_reminders_failed',
              error: error instanceof Error ? error.name : 'UnknownError',
            }),
          );
        }),
    );
  },
};
