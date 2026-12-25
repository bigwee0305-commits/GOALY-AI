#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { createMessageHandler, createCallbackQueryHandler } from '../../tgcloud/lib/bot/command-router.js';
import { createClockAdapter, createIdGenerator } from '../../tgcloud/lib/adapters/runtime.js';
import { readLocalBotConfig } from './config.js';
import { createLongPollingRunner } from './polling.js';
import { createLocalSqliteDbAdapter } from './sqlite-db.js';
import { createLocalBotApiAdapter, createLocalTelegramApi } from './telegram-api.js';

export function createLocalRunner(config, { fetchImpl = globalThis.fetch, onError = console.error } = {}) {
  const db = createLocalSqliteDbAdapter(config.dbPath);
  const api = createLocalTelegramApi(config.token, fetchImpl);
  const adapters = {
    db,
    botApi: createLocalBotApiAdapter(api),
    taskQueue: {
      enqueue: async () => { throw new Error('Scheduled tasks are unavailable in the local bot runner.'); },
    },
    clock: createClockAdapter(),
    idGenerator: createIdGenerator(),
  };

  return {
    db,
    poller: createLongPollingRunner({
      api,
      messageHandler: createMessageHandler(adapters, { miniAppUrl: config.miniAppUrl }),
      callbackQueryHandler: createCallbackQueryHandler(adapters, { miniAppUrl: config.miniAppUrl }),
      offsetStore: db,
      onError,
    }),
  };
}

async function main() {
  let config;
  try {
    config = readLocalBotConfig(process.env);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }

  const local = createLocalRunner(config);
  const stop = () => local.poller.stop();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  console.log(`GOALY local bot polling started. SQLite: ${local.db.filePath}`);
  if (!config.miniAppUrl) console.log('MINI_APP_URL is not set; /app will explain that the URL is not configured.');
  try {
    await local.poller.run();
  } catch (error) {
    if (!error?.diagnosticReported) console.error(error.message);
    process.exitCode = 1;
  } finally {
    local.db.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
