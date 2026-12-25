import { APP_NAME } from '../constants.js';
import { createServicesWithAdapters } from '../services/container.js';
import { createClockAdapter, createIdGenerator } from '../adapters/runtime.js';

async function getServices(adapterOverrides) {
  if (adapterOverrides?.db && adapterOverrides?.botApi) {
    const adapters = {
      ...adapterOverrides,
      clock: adapterOverrides.clock ?? createClockAdapter(),
      idGenerator: adapterOverrides.idGenerator ?? createIdGenerator(),
      taskQueue: adapterOverrides.taskQueue ?? {
        enqueue: async () => { throw new Error('Scheduled tasks are unavailable in this bot runner.'); },
      },
    };
    return createServicesWithAdapters(adapters);
  }

  // The Serverless adapter graph is loaded only when a runtime handler is invoked
  // without explicitly injected local/test adapters.
  const { createServices } = await import('../services/index.js');
  return createServices(adapterOverrides);
}

/**
 * Telegram Bot komanda va callback routeri (`tgcloud/lib/bot/command-router.js`).
 *
 * Rasmiy Telegram Serverless qoidasi:
 * `tgcloud/handlers/` ichida har bir fayl Telegram Bot API update turiga mos keladi
 * (`handlers/message.js`, `handlers/callback_query.js`). `/start`, `/help`, `/app`
 * komandalari `handlers/message.js` orqali shu routerga uzatiladi.
 *
 * Biznes logika bu yerda takrorlanmaydi — barcha profil, bugungi vazifa va statistika
 * amallari Phase 3 servislaridan (`services.auth`, `services.tasks`, `services.stats`) olinadi.
 */

function isSafeHttpsUrl(url) {
  return typeof url === 'string' && /^https:\/\/[^\s]+$/i.test(url.trim());
}

export function parseBotCommand(text) {
  if (typeof text !== 'string') return { command: null, args: '' };
  const trimmed = text.trim();
  if (!trimmed.startsWith('/')) return { command: null, args: trimmed };

  const match = trimmed.match(/^\/([a-zA-Z0-9_]+)(?:@[a-zA-Z0-9_]+)?(?:\s+([\s\S]*))?$/);
  if (!match) return { command: null, args: trimmed };

  return {
    command: `/${match[1].toLowerCase()}`,
    args: (match[2] ?? '').trim(),
  };
}

function buildAppInlineKeyboard(miniAppUrl) {
  const rows = [];
  if (isSafeHttpsUrl(miniAppUrl)) {
    rows.push([{ text: `🚀 ${APP_NAME} Mini App ni ochish`, web_app: { url: miniAppUrl.trim() } }]);
  }
  rows.push([
    { text: '📋 Bugungi vazifalar', callback_data: 'goaly:today' },
    { text: '❓ Yordam', callback_data: 'goaly:help' },
  ]);
  return { inline_keyboard: rows };
}

function buildStartText(user, todaySummary, miniAppUrl) {
  const openHint = isSafeHttpsUrl(miniAppUrl)
    ? 'Pastdagi tugma orqali Mini App’ni ochib maqsadlaringizni boshqaring.'
    : 'Mini App URL sozlanmagan. Administrator havolani sozlagach, /app orqali ochishingiz mumkin.';

  return [
    `Assalomu alaykum, ${user.first_name}! ${APP_NAME} ga xush kelibsiz.`,
    '',
    'Shaxsiy maqsadlaringizni yarating, kunlik/haftalik rejaga bo‘ling va progressni kuzating.',
    `Vaqt zonangiz: ${user.timezone} · Eslatmalar: ${user.reminder_enabled ? user.reminder_time_local : 'o‘chirilgan'}.`,
    `Bugungi vazifalar: ${todaySummary.completed}/${todaySummary.total} bajarilgan.`,
    '',
    openHint,
    '',
    'Buyruqlar: /app · /help',
  ].join('\n');
}

function buildHelpText() {
  return [
    `📘 ${APP_NAME} — Yordam`,
    '',
    'Mavjud buyruqlar:',
    '• /start — Profilni faollashtirish va boshlash',
    '• /app — Telegram Mini App’ga kirish',
    '• /help — Ushbu qo‘llanmani ko‘rsatish',
    '',
    'Mini App imkoniyatlari:',
    '• 7 xil maqsad turi (jamg‘arma, kitob, vazn, til, yugurish, biznes, custom)',
    '• Avtomatik deterministik reja (bosqichlar va vazifalar)',
    '• Kunlik check-in, progress foizi, streak va statistika',
    '• Vaqt zonangizga mos kunlik va haftalik eslatmalar',
  ].join('\n');
}

function buildAppText(user, miniAppUrl) {
  if (isSafeHttpsUrl(miniAppUrl)) {
    return `🚀 ${user.first_name}, ${APP_NAME} Mini App’ni ochish uchun pastdagi tugmani bosing.`;
  }
  return [
    `🚀 ${user.first_name}, ${APP_NAME} Mini App URL sozlanmagan. Administrator ommaviy HTTPS havolani sozlashi kerak.`,
    '',
    'Havola sozlangach /app buyrug‘ini qayta yuboring.',
  ].join('\n');
}

function buildTodaySummaryText(today) {
  if (today.summary.total === 0) {
    return `📋 ${today.date} (${today.timezone}): bugun uchun faol vazifa yo‘q. Mini App’da yangi maqsad yarating.`;
  }
  const lines = [
    `📋 Bugungi vazifalar (${today.date} · ${today.timezone})`,
    `Bajarilgan: ${today.summary.completed}/${today.summary.total} · Qolgan: ${today.summary.remaining}`,
    '',
  ];
  for (const item of today.items.slice(0, 10)) {
    const done = item.today_check_ins.some((c) => c.status === 'done' || c.status === 'partial');
    const mark = done ? '✅' : item.is_overdue ? '⚠️' : '⬜';
    lines.push(`${mark} ${item.title} (${item.goal_title})`);
  }
  return lines.join('\n');
}

export function createMessageHandler(adapterOverrides = {}, { miniAppUrl = null } = {}) {
  return async function handleMessage(message) {
    if (!message || !message.chat || !message.from) {
      return { ignored: true };
    }

    const services = await getServices(adapterOverrides);
    const { botApi } = services.adapters;
    const chatId = message.chat.id;
    const user = await services.auth.resolveBotUser(message.from);
    const { command } = parseBotCommand(message.text);

    if (command === '/start') {
      const today = await services.tasks.getTodayTasks(user);
      await botApi.sendMessage({
        chat_id: chatId,
        text: buildStartText(user, today.summary, miniAppUrl),
        reply_markup: buildAppInlineKeyboard(miniAppUrl),
      });
      return { handled: true, command: '/start', user_id: user.id };
    }

    if (command === '/help') {
      await botApi.sendMessage({
        chat_id: chatId,
        text: buildHelpText(),
        reply_markup: buildAppInlineKeyboard(miniAppUrl),
      });
      return { handled: true, command: '/help', user_id: user.id };
    }

    if (command === '/app') {
      await botApi.sendMessage({
        chat_id: chatId,
        text: buildAppText(user, miniAppUrl),
        reply_markup: buildAppInlineKeyboard(miniAppUrl),
      });
      return { handled: true, command: '/app', user_id: user.id };
    }

    await botApi.sendMessage({
      chat_id: chatId,
      text: `Buyruq tanilmadi. Mini App’ni ochish uchun /app yoki yordam uchun /help yuboring.`,
      reply_markup: buildAppInlineKeyboard(miniAppUrl),
    });
    return { handled: true, command: 'fallback', user_id: user.id };
  };
}

export function createCallbackQueryHandler(adapterOverrides = {}, { miniAppUrl = null } = {}) {
  return async function handleCallbackQuery(callbackQuery) {
    if (!callbackQuery || !callbackQuery.id || !callbackQuery.from) {
      return { ignored: true };
    }

    const services = await getServices(adapterOverrides);
    const { botApi } = services.adapters;
    const user = await services.auth.resolveBotUser(callbackQuery.from);
    const chatId = callbackQuery.message?.chat?.id ?? callbackQuery.from.id;
    const data = String(callbackQuery.data ?? '');

    if (data === 'goaly:today') {
      const today = await services.tasks.getTodayTasks(user);
      await botApi.answerCallbackQuery({ callback_query_id: callbackQuery.id });
      await botApi.sendMessage({
        chat_id: chatId,
        text: buildTodaySummaryText(today),
        reply_markup: buildAppInlineKeyboard(miniAppUrl),
      });
      return { handled: true, action: 'goaly:today', user_id: user.id };
    }

    if (data === 'goaly:help') {
      await botApi.answerCallbackQuery({ callback_query_id: callbackQuery.id });
      await botApi.sendMessage({
        chat_id: chatId,
        text: buildHelpText(),
        reply_markup: buildAppInlineKeyboard(miniAppUrl),
      });
      return { handled: true, action: 'goaly:help', user_id: user.id };
    }

    await botApi.answerCallbackQuery({
      callback_query_id: callbackQuery.id,
      text: 'Noma‘lum amal',
    });
    return { handled: true, action: 'unknown', user_id: user.id };
  };
}
