import { createTgCloudDbAdapter } from './db.js';
import { createClockAdapter, createIdGenerator } from './runtime.js';
import { createTgCloudTasksAdapter } from './tasks.js';
import { createTgCloudBotApiAdapter } from './telegram.js';

export { createTgCloudDbAdapter, fromSqlBool, fromSqlJson, toSqlBool, toSqlJson } from './db.js';
export { createClockAdapter, createIdGenerator, generateUuidV4 } from './runtime.js';
export { createTgCloudTasksAdapter } from './tasks.js';
export { classifyTelegramError, createTgCloudBotApiAdapter } from './telegram.js';

/**
 * Telegram Serverless runtime uchun standart dependency konteyneri.
 * Testlarda yoki boshqa backend (masalan PostgreSQL) ga ko'chishda
 * ushbu adapterlarning har biri alohida inject qilinishi mumkin.
 */
export function createTgCloudAdapters(overrides = {}) {
  const clock = overrides.clock ?? createClockAdapter();
  return {
    db: overrides.db ?? createTgCloudDbAdapter(),
    botApi: overrides.botApi ?? createTgCloudBotApiAdapter(),
    taskQueue:
      overrides.taskQueue ??
      createTgCloudTasksAdapter(undefined, { nowUnixSeconds: () => clock.nowUnixSeconds() }),
    clock,
    idGenerator: overrides.idGenerator ?? createIdGenerator(),
  };
}
