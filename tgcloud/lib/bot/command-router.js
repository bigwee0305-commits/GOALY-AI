import { APP_NAME } from '../constants.js';
import { createClockAdapter, createIdGenerator } from '../adapters/runtime.js';
import { createServicesWithAdapters } from '../services/container.js';
import { validateUuid } from '../validation.js';

async function getServices(adapterOverrides) {
  if (adapterOverrides?.db && adapterOverrides?.botApi) {
    const adapters = {
      ...adapterOverrides,
      clock: adapterOverrides.clock ?? createClockAdapter(),
      idGenerator: adapterOverrides.idGenerator ?? createIdGenerator(),
      taskQueue: adapterOverrides.taskQueue ?? {
        enqueue: async () => {
          throw new Error('Scheduled tasks are unavailable in this bot runner.');
        },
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
 * (`handlers/message.js`, `handlers/callback_query.js`).
 *
 * Qo‘llab-quvvatlanadigan buyruqlar:
 * `/start`, `/app`, `/today`, `/goals`, `/stats`, `/settings`, `/help`
 *
 * Qo‘llab-quvvatlanadigan callbacklar:
 * `goaly:today`, `goaly:goals`, `goaly:stats`, `goaly:settings`, `goaly:help`,
 * `goaly:done:<task_id>`, `goaly:toggle_reminder`, `goaly:toggle_weekly`
 *
 * Biznes logika bu yerda takrorlanmaydi — barcha profil, maqsad, vazifa, check-in va
 * statistika amallari Phase 3 servislaridan (`services.auth`, `services.goals`,
 * `services.tasks`, `services.checkIns`, `services.stats`) olinadi.
 */

export const BOT_COMMANDS = Object.freeze([
  Object.freeze({ command: 'start', description: 'Boshlash va asosiy menyu' }),
  Object.freeze({ command: 'app', description: 'GOALY AI Mini App ni ochish' }),
  Object.freeze({ command: 'today', description: 'Bugungi vazifalar va tezkor qayd' }),
  Object.freeze({ command: 'goals', description: 'Faol maqsadlar va progress' }),
  Object.freeze({ command: 'stats', description: 'Statistika va seriya (streak)' }),
  Object.freeze({ command: 'settings', description: 'Eslatmalar va profil sozlamalari' }),
  Object.freeze({ command: 'help', description: 'Yordam va buyruqlar ro‘yxati' }),
]);

const GOAL_TYPE_META = Object.freeze({
  reading: { icon: '📚', label: 'O‘qish' },
  language: { icon: '🌐', label: 'Til' },
  running: { icon: '🏃', label: 'Yugurish' },
  savings: { icon: '💰', label: 'Jamg‘arma' },
  weight: { icon: '⚖️', label: 'Vazn' },
  business: { icon: '💼', label: 'Biznes' },
  custom: { icon: '🎯', label: 'Boshqa' },
});

const PACE_LABELS = Object.freeze({
  ahead: '🟢 Oldinda',
  on_track: '🔵 Rejada',
  behind: '🟠 Ortda',
});

const WEEKDAYS_UZ = Object.freeze([
  'Dushanba',
  'Seshanba',
  'Chorshanba',
  'Payshanba',
  'Juma',
  'Shanba',
  'Yakshanba',
]);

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

function renderProgressBar(percent, width = 10) {
  const safe = Number.isFinite(percent) ? Math.min(100, Math.max(0, Math.round(percent))) : 0;
  const filled = Math.round((safe / 100) * width);
  return `${'█'.repeat(filled)}${'░'.repeat(Math.max(0, width - filled))} ${safe}%`;
}

function formatNumber(value) {
  if (!Number.isFinite(value)) return '0';
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
}

function truncateLabel(text, maxLength = 26) {
  const str = String(text ?? '').trim();
  if (str.length <= maxLength) return str;
  return `${str.slice(0, maxLength - 1)}…`;
}

function isTaskCompletedToday(task) {
  const hasProgress = task.today_check_ins.some(
    (entry) => entry.status === 'done' || entry.status === 'partial',
  );
  if (!hasProgress) return false;
  return (
    task.progress_mode !== 'cumulative' ||
    task.target_amount === null ||
    task.today_total_delta >= task.target_amount
  );
}

function getRemainingDelta(task) {
  if (task.progress_mode !== 'cumulative' || task.target_amount === null) return null;
  const remaining = Math.round((task.target_amount - task.today_total_delta) * 100) / 100;
  return remaining > 0 ? remaining : 0;
}

function canQuickComplete(task) {
  if (isTaskCompletedToday(task)) return false;
  if (task.progress_mode === 'habit') return true;
  if (task.progress_mode === 'cumulative') {
    const remaining = getRemainingDelta(task);
    return remaining !== null && remaining > 0;
  }
  return false;
}

function buildAppInlineKeyboard(miniAppUrl) {
  const rows = [];
  if (isSafeHttpsUrl(miniAppUrl)) {
    rows.push([{ text: `🚀 ${APP_NAME} Mini App ni ochish`, web_app: { url: miniAppUrl.trim() } }]);
  }
  rows.push([
    { text: '📋 Bugungi vazifalar', callback_data: 'goaly:today' },
    { text: '🎯 Maqsadlar', callback_data: 'goaly:goals' },
  ]);
  rows.push([
    { text: '📊 Statistika', callback_data: 'goaly:stats' },
    { text: '⚙️ Sozlamalar', callback_data: 'goaly:settings' },
  ]);
  rows.push([{ text: '❓ Yordam', callback_data: 'goaly:help' }]);
  return { inline_keyboard: rows };
}

function buildTodayInlineKeyboard(today, miniAppUrl) {
  const rows = [];
  if (isSafeHttpsUrl(miniAppUrl)) {
    rows.push([{ text: `🚀 ${APP_NAME} Mini App ni ochish`, web_app: { url: miniAppUrl.trim() } }]);
  }

  const actionable = today.items.filter(canQuickComplete).slice(0, 5);
  for (const task of actionable) {
    const remaining = getRemainingDelta(task);
    const suffix =
      task.progress_mode === 'cumulative' && remaining !== null
        ? ` (+${formatNumber(remaining)}${task.unit ? ` ${task.unit}` : ''})`
        : '';
    rows.push([
      {
        text: `✅ ${truncateLabel(task.title, 22)}${suffix}`,
        callback_data: `goaly:done:${task.id}`,
      },
    ]);
  }

  rows.push([
    { text: '🔄 Yangilash', callback_data: 'goaly:today' },
    { text: '🎯 Maqsadlar', callback_data: 'goaly:goals' },
    { text: '📊 Statistika', callback_data: 'goaly:stats' },
  ]);
  return { inline_keyboard: rows };
}

function buildSettingsInlineKeyboard(user, miniAppUrl) {
  const rows = [];
  if (isSafeHttpsUrl(miniAppUrl)) {
    rows.push([{ text: `🚀 ${APP_NAME} Mini App ni ochish`, web_app: { url: miniAppUrl.trim() } }]);
  }
  rows.push([
    {
      text: user.reminder_enabled
        ? '🔕 Kunlik eslatmani o‘chirish'
        : '🔔 Kunlik eslatmani yoqish',
      callback_data: 'goaly:toggle_reminder',
    },
  ]);
  rows.push([
    {
      text: user.weekly_summary_enabled
        ? '🔕 Haftalik xulosani o‘chirish'
        : '📅 Haftalik xulosani yoqish',
      callback_data: 'goaly:toggle_weekly',
    },
  ]);
  rows.push([
    { text: '📋 Bugungi vazifalar', callback_data: 'goaly:today' },
    { text: '📊 Statistika', callback_data: 'goaly:stats' },
  ]);
  return { inline_keyboard: rows };
}

function buildStartText(user, overview, miniAppUrl) {
  const openHint = isSafeHttpsUrl(miniAppUrl)
    ? 'Pastdagi tugma orqali yangilangan Mini App’ni oching yoki bot ichida tezkor menyudan foydalaning.'
    : 'Mini App URL sozlanmagan. Administrator havolani sozlagach, /app orqali ochishingiz mumkin — hozircha barcha asosiy amallarni shu yerda bajarishingiz mumkin.';

  const todayTotal = overview.today.total;
  const todayCompleted = overview.today.completed;
  const todayPct = todayTotal > 0 ? Math.round((todayCompleted / todayTotal) * 100) : 0;

  return [
    `Assalomu alaykum, ${user.first_name}! ${APP_NAME} ga xush kelibsiz.`,
    '',
    '✨ Shaxsiy maqsadlaringizni yarating, kunlik qadamlarni bajaring va izchilligingizni kuzating.',
    '',
    `📊 Bugungi holat: ${renderProgressBar(todayPct)} (${todayCompleted}/${todayTotal})`,
    `🎯 Faol maqsadlar: ${overview.active_goals_count} · Yakunlangan: ${overview.completed_goals_count}`,
    `🔥 Joriy seriya: ${overview.streak.current_days} kun (eng uzun: ${overview.streak.longest_days} kun)`,
    `🕒 Vaqt zonangiz: ${user.timezone} · Eslatmalar: ${user.reminder_enabled ? user.reminder_time_local : 'o‘chirilgan'}`,
    '',
    openHint,
    '',
    'Buyruqlar: /today · /goals · /stats · /settings · /app · /help',
  ].join('\n');
}

function buildHelpText() {
  return [
    `📘 ${APP_NAME} — Yordam`,
    '',
    'Mavjud buyruqlar:',
    '• /start — Profilni faollashtirish va asosiy xulosa',
    '• /app — Telegram Mini App’ni ochish',
    '• /today — Bugungi vazifalar va bir bosishda bajarish',
    '• /goals — Faol maqsadlar, muddat va progress',
    '• /stats — 7 kunlik statistika va seriya (streak)',
    '• /settings — Eslatmalar va haftalik xulosa sozlamalari',
    '• /help — Ushbu qo‘llanmani ko‘rsatish',
    '',
    'Mini App imkoniyatlari:',
    '• Dark va Light zamonaviy gradient interfeys',
    '• 7 xil maqsad turi (o‘qish, til, yugurish, jamg‘arma, vazn, biznes, boshqa)',
    '• Avtomatik deterministik reja (bosqichlar va vazifalar)',
    '• Kunlik check-in, progress foizi, streak va 7/30/90 kunlik statistika',
    '• Vaqt zonangizga mos kunlik va haftalik eslatmalar',
  ].join('\n');
}

function buildAppText(user, miniAppUrl) {
  if (isSafeHttpsUrl(miniAppUrl)) {
    return [
      `🚀 ${user.first_name}, ${APP_NAME} Mini App’ni ochish uchun pastdagi tugmani bosing.`,
      '',
      'Mini App ichida Dark/Light mavzu, interaktiv dashboard, maqsadlar, vazifalar va statistika mavjud.',
    ].join('\n');
  }
  return [
    `🚀 ${user.first_name}, ${APP_NAME} Mini App URL sozlanmagan. Administrator ommaviy HTTPS havolani sozlashi kerak.`,
    '',
    'Havola sozlangach /app buyrug‘ini qayta yuboring. Hozircha /today, /goals va /stats orqali botda davom etishingiz mumkin.',
  ].join('\n');
}

function buildTodaySummaryText(today, bannerLine = null) {
  const headerLines = [];
  if (bannerLine) {
    headerLines.push(bannerLine, '');
  }

  if (today.summary.total === 0) {
    headerLines.push(
      `📋 Bugungi vazifalar (${today.date} · ${today.timezone})`,
      'Bugun uchun faol vazifa yo‘q. Mini App’da yangi maqsad yarating yoki /goals orqali rejalaringizni ko‘ring.',
    );
    return headerLines.join('\n');
  }

  const pct = Math.round((today.summary.completed / today.summary.total) * 100);
  const lines = [
    ...headerLines,
    `📋 Bugungi vazifalar (${today.date} · ${today.timezone})`,
    `${renderProgressBar(pct)} · ${today.summary.completed}/${today.summary.total} bajarilgan`,
    '',
  ];

  for (const item of today.items.slice(0, 10)) {
    const completed = isTaskCompletedToday(item);
    const hasPartial = !completed && item.today_check_ins.some((c) => c.status === 'partial');
    const isSkipped = !completed && !hasPartial && item.today_check_ins.some((c) => c.status === 'skipped');
    const mark = completed ? '✅' : hasPartial ? '🟡' : isSkipped ? '⏭️' : item.is_overdue ? '⚠️' : '⬜';
    const metric =
      item.progress_mode === 'cumulative' && item.target_amount !== null
        ? ` — ${formatNumber(item.today_total_delta)}/${formatNumber(item.target_amount)}${item.unit ? ` ${item.unit}` : ''}`
        : '';
    lines.push(`${mark} ${item.title}${metric} (${item.goal_title})`);
  }

  if (today.items.some(canQuickComplete)) {
    lines.push('', '👇 Tezkor belgilash uchun pastdagi tugmani bosing:');
  }

  return lines.join('\n');
}

function buildGoalsSummaryText(goalsList) {
  if (!goalsList.items.length) {
    return [
      '🎯 Faol maqsadlar',
      '',
      'Hozircha faol maqsadingiz yo‘q. Mini App’ni ochib birinchi maqsadingizni yarating!',
    ].join('\n');
  }

  const lines = [`🎯 Faol maqsadlar (${goalsList.items.length} ta)`, ''];
  for (const goal of goalsList.items.slice(0, 8)) {
    const meta = GOAL_TYPE_META[goal.goal_type] ?? GOAL_TYPE_META.custom;
    const pace = PACE_LABELS[goal.pace_status] ?? '';
    const daysText =
      goal.days_remaining < 0
        ? `${Math.abs(goal.days_remaining)} kun kechikdi`
        : goal.days_remaining === 0
          ? 'muddat bugun'
          : `${goal.days_remaining} kun qoldi`;

    lines.push(
      `${meta.icon} ${goal.title}`,
      `   ${renderProgressBar(goal.progress_percent)} · ${formatNumber(goal.current_value)}/${formatNumber(goal.target_value)} ${goal.unit}`,
      `   ${pace} · ${goal.deadline_date} (${daysText})`,
      '',
    );
  }

  return lines.join('\n').trimEnd();
}

function buildStatsSummaryText(overview) {
  const todayPct = overview.today.total > 0 ? Math.round(overview.today.completion_rate) : 0;
  const activeDays7d = overview.daily_series.filter(
    (day) => day.completed_tasks + day.partial_tasks > 0,
  ).length;
  const totalDone7d = overview.daily_series.reduce((sum, day) => sum + day.completed_tasks, 0);
  const totalPartial7d = overview.daily_series.reduce((sum, day) => sum + day.partial_tasks, 0);

  const strip = overview.daily_series
    .slice(-7)
    .map((day) => {
      if (day.completed_tasks > 0) return '🟧';
      if (day.partial_tasks > 0) return '🟦';
      if (day.skipped_tasks > 0) return '▫️';
      return '⬜';
    })
    .join(' ');

  return [
    `📊 ${APP_NAME} — Statistika (so‘nggi 7 kun)`,
    `🕒 Vaqt zonasi: ${overview.timezone}`,
    '',
    `📋 Bugun: ${renderProgressBar(todayPct)} (${overview.today.completed}/${overview.today.total})`,
    `🔥 Joriy seriya: ${overview.streak.current_days} kun (eng uzun: ${overview.streak.longest_days} kun)`,
    `✅ To‘liq kunlar: ${overview.streak.done_days} · Qisman: ${overview.streak.partial_days}`,
    '',
    `🎯 Maqsadlar: ${overview.active_goals_count} faol · ${overview.completed_goals_count} yakunlangan`,
    `   🟢 Oldinda: ${overview.goals_pace_breakdown.ahead} · 🔵 Rejada: ${overview.goals_pace_breakdown.on_track} · 🟠 Ortda: ${overview.goals_pace_breakdown.behind}`,
    '',
    `📅 7 kunlik faollik (${activeDays7d}/${overview.daily_series.length} kun faol):`,
    strip || '⬜',
    `Bajarildi: ${totalDone7d} · Qisman: ${totalPartial7d}`,
  ].join('\n');
}

function buildSettingsText(user, bannerLine = null) {
  const weekdayLabel = WEEKDAYS_UZ[(user.weekly_summary_weekday ?? 7) - 1] ?? 'Yakshanba';
  const lines = [];
  if (bannerLine) lines.push(bannerLine, '');
  lines.push(
    `⚙️ ${APP_NAME} — Sozlamalar`,
    '',
    `👤 Ism: ${user.first_name}`,
    `🌍 Til: ${user.language_code}`,
    `🕒 Vaqt zonasi: ${user.timezone}`,
    `🔔 Kunlik eslatma: ${user.reminder_enabled ? `Yoqilgan (${user.reminder_time_local})` : 'O‘chirilgan'}`,
    `📅 Haftalik xulosa: ${user.weekly_summary_enabled ? `Yoqilgan (${weekdayLabel})` : 'O‘chirilgan'}`,
    '',
    'Tezkor o‘zgartirish uchun pastdagi tugmalardan foydalaning; vaqt va tilni Mini App ichidagi Profil bo‘limidan sozlashingiz mumkin.',
  );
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
      const overview = await services.stats.getOverview(user, { range: '7d' });
      await botApi.sendMessage({
        chat_id: chatId,
        text: buildStartText(user, overview, miniAppUrl),
        reply_markup: buildAppInlineKeyboard(miniAppUrl),
      });
      return { handled: true, command: '/start', user_id: user.id };
    }

    if (command === '/today') {
      const today = await services.tasks.getTodayTasks(user);
      await botApi.sendMessage({
        chat_id: chatId,
        text: buildTodaySummaryText(today),
        reply_markup: buildTodayInlineKeyboard(today, miniAppUrl),
      });
      return { handled: true, command: '/today', user_id: user.id };
    }

    if (command === '/goals') {
      const goalsList = await services.goals.listGoals(user, { status: 'active', limit: 10 });
      await botApi.sendMessage({
        chat_id: chatId,
        text: buildGoalsSummaryText(goalsList),
        reply_markup: buildAppInlineKeyboard(miniAppUrl),
      });
      return { handled: true, command: '/goals', user_id: user.id };
    }

    if (command === '/stats') {
      const overview = await services.stats.getOverview(user, { range: '7d' });
      await botApi.sendMessage({
        chat_id: chatId,
        text: buildStatsSummaryText(overview),
        reply_markup: buildAppInlineKeyboard(miniAppUrl),
      });
      return { handled: true, command: '/stats', user_id: user.id };
    }

    if (command === '/settings') {
      await botApi.sendMessage({
        chat_id: chatId,
        text: buildSettingsText(user),
        reply_markup: buildSettingsInlineKeyboard(user, miniAppUrl),
      });
      return { handled: true, command: '/settings', user_id: user.id };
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
      text: 'Buyruq tanilmadi. Mini App’ni ochish uchun /app, bugungi vazifalar uchun /today yoki yordam uchun /help yuboring.',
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
    const { botApi, idGenerator } = services.adapters;
    const user = await services.auth.resolveBotUser(callbackQuery.from);
    const chatId = callbackQuery.message?.chat?.id ?? callbackQuery.from.id;
    const data = String(callbackQuery.data ?? '');

    if (data === 'goaly:today') {
      const today = await services.tasks.getTodayTasks(user);
      await botApi.answerCallbackQuery({ callback_query_id: callbackQuery.id });
      await botApi.sendMessage({
        chat_id: chatId,
        text: buildTodaySummaryText(today),
        reply_markup: buildTodayInlineKeyboard(today, miniAppUrl),
      });
      return { handled: true, action: 'goaly:today', user_id: user.id };
    }

    if (data === 'goaly:goals') {
      const goalsList = await services.goals.listGoals(user, { status: 'active', limit: 10 });
      await botApi.answerCallbackQuery({ callback_query_id: callbackQuery.id });
      await botApi.sendMessage({
        chat_id: chatId,
        text: buildGoalsSummaryText(goalsList),
        reply_markup: buildAppInlineKeyboard(miniAppUrl),
      });
      return { handled: true, action: 'goaly:goals', user_id: user.id };
    }

    if (data === 'goaly:stats') {
      const overview = await services.stats.getOverview(user, { range: '7d' });
      await botApi.answerCallbackQuery({ callback_query_id: callbackQuery.id });
      await botApi.sendMessage({
        chat_id: chatId,
        text: buildStatsSummaryText(overview),
        reply_markup: buildAppInlineKeyboard(miniAppUrl),
      });
      return { handled: true, action: 'goaly:stats', user_id: user.id };
    }

    if (data === 'goaly:settings') {
      await botApi.answerCallbackQuery({ callback_query_id: callbackQuery.id });
      await botApi.sendMessage({
        chat_id: chatId,
        text: buildSettingsText(user),
        reply_markup: buildSettingsInlineKeyboard(user, miniAppUrl),
      });
      return { handled: true, action: 'goaly:settings', user_id: user.id };
    }

    if (data === 'goaly:toggle_reminder') {
      const { user: updated } = await services.auth.updateSettings(user.id, {
        reminder_enabled: !user.reminder_enabled,
      });
      const statusText = updated.reminder_enabled
        ? '🔔 Kunlik eslatmalar yoqildi.'
        : '🔕 Kunlik eslatmalar o‘chirildi.';
      await botApi.answerCallbackQuery({
        callback_query_id: callbackQuery.id,
        text: statusText,
      });
      await botApi.sendMessage({
        chat_id: chatId,
        text: buildSettingsText(updated, statusText),
        reply_markup: buildSettingsInlineKeyboard(updated, miniAppUrl),
      });
      return { handled: true, action: 'goaly:toggle_reminder', user_id: user.id };
    }

    if (data === 'goaly:toggle_weekly') {
      const { user: updated } = await services.auth.updateSettings(user.id, {
        weekly_summary_enabled: !user.weekly_summary_enabled,
      });
      const statusText = updated.weekly_summary_enabled
        ? '📅 Haftalik xulosa yoqildi.'
        : '🔕 Haftalik xulosa o‘chirildi.';
      await botApi.answerCallbackQuery({
        callback_query_id: callbackQuery.id,
        text: statusText,
      });
      await botApi.sendMessage({
        chat_id: chatId,
        text: buildSettingsText(updated, statusText),
        reply_markup: buildSettingsInlineKeyboard(updated, miniAppUrl),
      });
      return { handled: true, action: 'goaly:toggle_weekly', user_id: user.id };
    }

    if (data.startsWith('goaly:done:')) {
      const taskId = data.slice('goaly:done:'.length).trim();
      if (!validateUuid(taskId, 'task_id').ok) {
        await botApi.answerCallbackQuery({
          callback_query_id: callbackQuery.id,
          text: 'Vazifa identifikatori noto‘g‘ri',
        });
        return { handled: true, action: 'goaly:done:invalid', user_id: user.id };
      }

      const todayBefore = await services.tasks.getTodayTasks(user);
      const task = todayBefore.items.find((item) => item.id === taskId);
      if (!task) {
        await botApi.answerCallbackQuery({
          callback_query_id: callbackQuery.id,
          text: 'Vazifa bugungi ro‘yxatda topilmadi',
        });
        return { handled: true, action: 'goaly:done:not_found', user_id: user.id };
      }

      if (isTaskCompletedToday(task)) {
        await botApi.answerCallbackQuery({
          callback_query_id: callbackQuery.id,
          text: 'Bu vazifa bugun allaqachon bajarilgan ✅',
        });
        return { handled: true, action: 'goaly:done:already_done', user_id: user.id };
      }

      if (!canQuickComplete(task)) {
        await botApi.answerCallbackQuery({
          callback_query_id: callbackQuery.id,
          text: 'Aniq qiymatni Mini App ichida kiriting',
        });
        await botApi.sendMessage({
          chat_id: chatId,
          text: `📝 “${task.title}” uchun aniq qiymat kiritish talab qilinadi. Mini App’ni ochib progress qaydini kiriting.`,
          reply_markup: buildAppInlineKeyboard(miniAppUrl),
        });
        return { handled: true, action: 'goaly:done:needs_input', user_id: user.id };
      }

      const remaining = getRemainingDelta(task);
      const checkInRes = await services.checkIns.createCheckIn(user, task.goal_id, {
        task_id: task.id,
        status: 'done',
        value_delta: task.progress_mode === 'cumulative' ? remaining : null,
        recorded_value: null,
        note: null,
        occurred_on: todayBefore.date,
        idempotency_key: idGenerator.nextUuid(),
      });

      const todayAfter = await services.tasks.getTodayTasks(user);
      const banner = `✅ “${task.title}” bajarildi! Maqsad progressi: ${Math.round(checkInRes.goal_progress.progress_percent)}%`;

      await botApi.answerCallbackQuery({
        callback_query_id: callbackQuery.id,
        text: 'Progress saqlandi ✅',
      });
      await botApi.sendMessage({
        chat_id: chatId,
        text: buildTodaySummaryText(todayAfter, banner),
        reply_markup: buildTodayInlineKeyboard(todayAfter, miniAppUrl),
      });
      return {
        handled: true,
        action: 'goaly:done',
        user_id: user.id,
        task_id: task.id,
        check_in_id: checkInRes.check_in.id,
      };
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
