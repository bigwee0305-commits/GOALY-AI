#!/usr/bin/env node
import { pathToFileURL } from 'node:url';

export const TELEGRAM_BOT_COMMANDS = [
  { command: 'start', description: 'Boshlash va asosiy menyu' },
  { command: 'app', description: 'GOALY AI Mini App ni ochish' },
  { command: 'today', description: 'Bugungi vazifalar va tezkor qayd' },
  { command: 'goals', description: 'Faol maqsadlar va progress' },
  { command: 'stats', description: 'Statistika va seriya (streak)' },
  { command: 'coach', description: 'AI Murabbiy (Gemini) shaxsiy tahlili' },
  { command: 'settings', description: 'Eslatmalar va profil sozlamalari' },
  { command: 'help', description: 'Yordam va buyruqlar ro‘yxati' },
];

function assertHttpsUrl(value, envName) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) {
    throw new Error(`${envName} muhit o‘zgaruvchisi talab qilinadi.`);
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${envName} yaroqli HTTPS manzil bo‘lishi kerak.`);
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`${envName} faqat https:// protokoli bilan boshlanishi shart.`);
  }
  return trimmed.replace(/\/+$/, '');
}

export function readSetupConfig(env, argv = []) {
  const dryRun = argv.includes('--dry-run');
  const botToken = typeof env.BOT_TOKEN === 'string' ? env.BOT_TOKEN.trim() : '';
  if (!botToken) {
    throw new Error('BOT_TOKEN muhit o‘zgaruvchisi talab qilinadi (@BotFather dan olinadi).');
  }
  if (!/^\d+:[A-Za-z0-9_-]{20,}$/.test(botToken)) {
    throw new Error('BOT_TOKEN formati noto‘g‘ri ko‘rinmoqda.');
  }

  const workerUrl = assertHttpsUrl(env.WORKER_URL, 'WORKER_URL');
  const webhookUrl = `${workerUrl}/api/v1/telegram/webhook`;

  const webhookSecret =
    typeof env.TELEGRAM_WEBHOOK_SECRET === 'string' ? env.TELEGRAM_WEBHOOK_SECRET.trim() : '';
  if (!webhookSecret || webhookSecret.length < 16) {
    throw new Error(
      'TELEGRAM_WEBHOOK_SECRET talab qilinadi (kamida 16 belgi; Cloudflare Worker secret bilan bir xil bo‘lsin).',
    );
  }
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(webhookSecret)) {
    throw new Error(
      'TELEGRAM_WEBHOOK_SECRET faqat A-Z, a-z, 0-9, _ va - belgilaridan iborat bo‘lishi kerak (Telegram talabi).',
    );
  }

  const miniAppUrl = env.MINI_APP_URL ? assertHttpsUrl(env.MINI_APP_URL, 'MINI_APP_URL') : null;

  return {
    dryRun,
    botToken,
    workerUrl,
    webhookUrl,
    webhookSecret,
    miniAppUrl,
  };
}

function redactToken(text, token) {
  if (!token) return String(text);
  return String(text).split(token).join('[REDACTED_BOT_TOKEN]');
}

async function callTelegram(botToken, method, body, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(`https://api.telegram.org/bot${botToken}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw new Error(
      `Telegram API (${method}) tarmoq xatosi: ${redactToken(err?.message ?? 'unknown', botToken)}`,
    );
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error(`Telegram API (${method}) noto‘g‘ri JSON qaytardi (HTTP ${response.status}).`);
  }

  if (!response.ok || !data?.ok) {
    const desc = redactToken(data?.description ?? `HTTP ${response.status}`, botToken);
    throw new Error(`Telegram API (${method}) rad etdi: ${desc}`);
  }
  return data.result;
}

export async function runBotWebhookSetup(
  config,
  { fetchImpl = globalThis.fetch, log = console.log } = {},
) {
  const plan = [
    {
      method: 'setWebhook',
      body: {
        url: config.webhookUrl,
        secret_token: config.webhookSecret,
        allowed_updates: ['message', 'callback_query', 'pre_checkout_query'],
        drop_pending_updates: false,
      },
    },
    {
      method: 'setMyCommands',
      body: { commands: TELEGRAM_BOT_COMMANDS },
    },
  ];

  if (config.miniAppUrl) {
    plan.push({
      method: 'setChatMenuButton',
      body: {
        menu_button: {
          type: 'web_app',
          text: 'GOALY AI',
          web_app: { url: config.miniAppUrl },
        },
      },
    });
  }

  if (config.dryRun) {
    log('[DRY-RUN] Quyidagi Telegram Bot API so‘rovlari yuboriladi (secretlar yashirilgan):');
    log(`  1. setWebhook -> ${config.webhookUrl} (secret_token: [SET], allowed_updates: message, callback_query)`);
    log(`  2. setMyCommands -> ${TELEGRAM_BOT_COMMANDS.length} ta buyruq`);
    if (config.miniAppUrl) {
      log(`  3. setChatMenuButton -> WebApp (${config.miniAppUrl})`);
    }
    return { dryRun: true, steps: plan.map((item) => item.method) };
  }

  const completed = [];
  for (const step of plan) {
    await callTelegram(config.botToken, step.method, step.body, fetchImpl);
    completed.push(step.method);
    log(`✓ ${step.method} muvaffaqiyatli bajarildi`);
  }

  const info = await callTelegram(config.botToken, 'getWebhookInfo', {}, fetchImpl);
  log(
    `✓ Webhook tasdiqlandi: ${info?.url ?? '(noma‘lum)'} (pending_update_count: ${info?.pending_update_count ?? 0})`,
  );

  return { dryRun: false, steps: completed, webhookUrl: info?.url ?? config.webhookUrl };
}

async function main() {
  try {
    const config = readSetupConfig(process.env, process.argv.slice(2));
    await runBotWebhookSetup(config);
  } catch (error) {
    console.error(`Xato: ${error?.message ?? 'Noma‘lum xatolik'}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
