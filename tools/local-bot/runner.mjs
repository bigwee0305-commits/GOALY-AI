#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import {
  BOT_COMMANDS,
  createCallbackQueryHandler,
  createMessageHandler,
} from '../../tgcloud/lib/bot/command-router.js';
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
    api,
    poller: createLongPollingRunner({
      api,
      messageHandler: createMessageHandler(adapters, { miniAppUrl: config.miniAppUrl }),
      callbackQueryHandler: createCallbackQueryHandler(adapters, { miniAppUrl: config.miniAppUrl }),
      offsetStore: db,
      onError,
    }),
  };
}

export async function syncLocalBotMenu(api, miniAppUrl, { onError = console.error } = {}) {
  try {
    await api.setMyCommands(BOT_COMMANDS);
    if (miniAppUrl) {
      await api.setChatMenuButton({
        type: 'web_app',
        text: 'GOALY AI',
        web_app: { url: miniAppUrl },
      });
    }
  } catch (error) {
    onError(`Could not sync Telegram bot commands/menu button: ${error?.message ?? 'unknown error'}`);
  }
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
  await syncLocalBotMenu(local.api, config.miniAppUrl);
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
