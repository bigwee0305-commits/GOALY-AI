import {
  APP_NAME,
  createModeScopedCheckInSchema,
  DEFAULT_LANGUAGE_CODE,
  uuidSchema,
  type MetricMode,
} from '@goaly/shared';
import { decodeAiCheckInCallback, parseBotFreeText } from '../ai/bot-nlu.js';
import { generateAiCoachAdvice } from '../ai/coach.js';
import type { GeminiClient } from '../ai/gemini-client.js';
import { toPublicUser } from '../auth/middleware.js';
import type { D1Database, D1Row } from '../db/d1.js';
import {
  createBillingRepository,
  createChallengeRepository,
  createCheckInRepository,
  createGoalRepository,
  createGrowthRepository,
  createTaskRepository,
  createUserRepository,
} from '../db/repositories.js';
import { getProPlan, parseStarsPayload } from '../routes/billing.js';
import {
  PRO_DAYS_FOR_INVITED_FRIEND,
  PRO_DAYS_PER_FRIEND,
} from '../routes/growth.js';
import type { TelegramBotApi, TelegramInlineKeyboardMarkup } from './bot-api.js';

export interface TelegramUserPayload {
  id: number;
  first_name?: string;
  username?: string;
  language_code?: string;
}

export interface TelegramUpdate {
  update_id?: number;
  pre_checkout_query?: {
    id: string;
    from?: TelegramUserPayload;
    currency: string;
    total_amount: number;
    invoice_payload: string;
  };
  message?: {
    message_id?: number;
    chat?: { id: number; type?: string };
    from?: TelegramUserPayload;
    text?: string;
    successful_payment?: {
      currency: string;
      total_amount: number;
      invoice_payload: string;
      telegram_payment_charge_id: string;
    };
  };
  callback_query?: {
    id: string;
    from?: TelegramUserPayload;
    message?: { chat?: { id: number } };
    data?: string;
  };
}

export interface WebhookHandleResult {
  handled: boolean;
  ignored?: boolean;
  kind?: 'message' | 'callback_query' | 'pre_checkout_query';
  action?: string;
  user_id?: string;
}

function isAdminTelegramId(
  telegramId: number,
  rawAdminIds: string | null | undefined,
): boolean {
  if (!rawAdminIds) return false;
  const set = new Set(
    rawAdminIds
      .split(/[\s,;]+/)
      .map((item) => item.trim())
      .filter((item) => /^\d+$/.test(item)),
  );
  return set.has(String(telegramId));
}

export const WORKER_BOT_COMMANDS = [
  { command: 'start', description: 'Boshlash va asosiy menyu' },
  { command: 'app', description: 'GOALY AI Mini App ni ochish' },
  { command: 'today', description: 'Bugungi vazifalar va tezkor qayd' },
  { command: 'goals', description: 'Faol maqsadlar va progress' },
  { command: 'stats', description: 'Statistika va seriya (streak)' },
  { command: 'coach', description: 'AI Murabbiy (Gemini) shaxsiy tahlili' },
  { command: 'settings', description: 'Eslatmalar va profil sozlamalari' },
  { command: 'help', description: 'Yordam va buyruqlar ro‘yxati' },
] as const;

const GOAL_TYPE_META: Record<string, { icon: string; label: string }> = {
  reading: { icon: '📚', label: 'O‘qish' },
  language: { icon: '🌐', label: 'Til' },
  running: { icon: '🏃', label: 'Yugurish' },
  savings: { icon: '💰', label: 'Jamg‘arma' },
  weight: { icon: '⚖️', label: 'Vazn' },
  business: { icon: '💼', label: 'Biznes' },
  custom: { icon: '🎯', label: 'Boshqa' },
};

const WEEKDAYS_UZ = [
  'Dushanba',
  'Seshanba',
  'Chorshanba',
  'Payshanba',
  'Juma',
  'Shanba',
  'Yakshanba',
];

function isSafeHttpsUrl(url: string | null | undefined): url is string {
  return typeof url === 'string' && /^https:\/\/[^\s]+$/i.test(url.trim());
}

export function parseCommand(text: string | undefined): { command: string | null; args: string } {
  if (typeof text !== 'string') return { command: null, args: '' };
  const trimmed = text.trim();
  if (!trimmed.startsWith('/')) return { command: null, args: trimmed };
  const match = /^\/([a-zA-Z0-9_]+)(?:@[a-zA-Z0-9_]+)?(?:\s+([\s\S]*))?$/.exec(trimmed);
  if (!match) return { command: null, args: trimmed };
  return { command: `/${match[1]!.toLowerCase()}`, args: (match[2] ?? '').trim() };
}

function getLocalDateParts(now: Date, timezone: string): { date: string; weekday: number } {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
    }).formatToParts(now);
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    const wk = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
    const weekdayMap: Record<string, number> = {
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
      Sun: 7,
    };
    if (year && month && day) {
      return { date: `${year}-${month}-${day}`, weekday: weekdayMap[wk] ?? 1 };
    }
  } catch {
    // Fallback to UTC
  }
  const iso = now.toISOString().slice(0, 10);
  const utcDay = now.getUTCDay();
  return { date: iso, weekday: utcDay === 0 ? 7 : utcDay };
}

function addDays(isoDate: string, delta: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

function renderBar(percent: number, width = 10): string {
  const safe = Number.isFinite(percent) ? Math.min(100, Math.max(0, Math.round(percent))) : 0;
  const filled = Math.round((safe / 100) * width);
  return `${'█'.repeat(filled)}${'░'.repeat(Math.max(0, width - filled))} ${safe}%`;
}

function formatNum(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
}

function truncate(text: string, max = 22): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

function computeGoalProgressPercent(goal: D1Row): number {
  const mode = String(goal.metric_mode);
  const direction = String(goal.metric_direction);
  const start = Number(goal.start_value ?? 0);
  const target = Number(goal.target_value ?? 0);
  const current = Number(goal.current_value ?? 0);

  if (mode === 'habit') {
    if (target <= 0) return 0;
    return Math.min(100, Math.max(0, Math.round((current / target) * 100)));
  }
  if (direction === 'maintain') {
    const diff = Math.abs(current - target);
    const band = Math.max(1, Math.abs(target) * 0.03);
    return diff <= band ? 100 : Math.max(0, Math.round((1 - diff / (band * 5)) * 100));
  }
  const span = direction === 'decrease' ? start - target : target - start;
  if (span <= 0) return 0;
  const progressed = direction === 'decrease' ? start - current : current - start;
  return Math.min(100, Math.max(0, Math.round((progressed / span) * 100)));
}

function computeDaysRemaining(deadlineDate: string, todayDate: string): number {
  const a = Date.parse(`${deadlineDate}T00:00:00.000Z`);
  const b = Date.parse(`${todayDate}T00:00:00.000Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((a - b) / 86_400_000);
}

function computeStreakDays(checkIns: readonly D1Row[], todayDate: string): {
  current_days: number;
  done_days: number;
  partial_days: number;
} {
  const byDate = new Map<string, { done: boolean; partial: boolean }>();
  for (const ci of checkIns) {
    const date = String(ci.occurred_on);
    const status = String(ci.status);
    if (status !== 'done' && status !== 'partial') continue;
    const entry = byDate.get(date) ?? { done: false, partial: false };
    if (status === 'done') entry.done = true;
    else entry.partial = true;
    byDate.set(date, entry);
  }

  let doneDays = 0;
  let partialDays = 0;
  for (const entry of byDate.values()) {
    if (entry.done) doneDays += 1;
    else if (entry.partial) partialDays += 1;
  }

  let cursor = byDate.has(todayDate) ? todayDate : addDays(todayDate, -1);
  let current = 0;
  while (byDate.has(cursor)) {
    current += 1;
    cursor = addDays(cursor, -1);
  }

  return { current_days: current, done_days: doneDays, partial_days: partialDays };
}

interface TodayTaskView {
  id: string;
  goal_id: string;
  goal_title: string;
  title: string;
  progress_mode: 'cumulative' | 'measurement' | 'habit';
  target_amount: number | null;
  unit: string | null;
  is_overdue: boolean;
  today_total_delta: number;
  completed: boolean;
  partial: boolean;
  skipped: boolean;
}

async function loadTodayTasks(
  db: D1Database,
  userId: string,
  timezone: string,
  now: Date,
): Promise<{
  date: string;
  timezone: string;
  items: TodayTaskView[];
  completed: number;
  total: number;
  remaining: number;
}> {
  const { date, weekday } = getLocalDateParts(now, timezone);
  const taskRepo = createTaskRepository(db);
  const checkInRepo = createCheckInRepository(db);

  const [rawTasks, todayCheckIns] = await Promise.all([
    taskRepo.listActiveWithGoalForUser(userId),
    checkInRepo.listActiveByUserDate(userId, date),
  ]);

  const byTask = new Map<string, D1Row[]>();
  for (const ci of todayCheckIns) {
    if (ci.task_id == null) continue;
    const key = String(ci.task_id);
    const arr = byTask.get(key) ?? [];
    arr.push(ci);
    byTask.set(key, arr);
  }

  const items: TodayTaskView[] = [];
  for (const row of rawTasks) {
    const rec = String(row.recurrence_type);
    const dueDate = row.due_date == null ? null : String(row.due_date);
    let scheduled = false;
    if (rec === 'daily') {
      scheduled = true;
    } else if (rec === 'weekly') {
      const weekdays = Array.isArray(row.scheduled_weekdays)
        ? (row.scheduled_weekdays as number[])
        : typeof row.scheduled_weekdays === 'string'
          ? (JSON.parse(row.scheduled_weekdays) as number[])
          : null;
      scheduled = !weekdays || weekdays.length === 0 || weekdays.includes(weekday);
    } else if (rec === 'once') {
      scheduled = dueDate === null || dueDate <= date;
    }
    if (!scheduled) continue;

    const id = String(row.id);
    const entries = byTask.get(id) ?? [];
    const totalDelta = entries.reduce((sum, item) => sum + Number(item.value_delta ?? 0), 0);
    const progressMode = String(row.progress_mode) as TodayTaskView['progress_mode'];
    const targetAmount = row.target_amount == null ? null : Number(row.target_amount);
    const hasProgress = entries.some((e) => e.status === 'done' || e.status === 'partial');
    const completed =
      hasProgress &&
      (progressMode !== 'cumulative' || targetAmount === null || totalDelta >= targetAmount);
    const partial = !completed && hasProgress;
    const skipped = !completed && !partial && entries.some((e) => e.status === 'skipped');

    items.push({
      id,
      goal_id: String(row.goal_id),
      goal_title: String(row.goal_title ?? ''),
      title: String(row.title),
      progress_mode: progressMode,
      target_amount: targetAmount,
      unit: row.unit == null ? null : String(row.unit),
      is_overdue: Boolean(dueDate && dueDate < date && !completed),
      today_total_delta: Math.round(totalDelta * 100) / 100,
      completed,
      partial,
      skipped,
    });
  }

  const completedCount = items.filter((t) => t.completed).length;
  return {
    date,
    timezone,
    items,
    completed: completedCount,
    total: items.length,
    remaining: Math.max(0, items.length - completedCount),
  };
}

function getRemainingDelta(task: TodayTaskView): number | null {
  if (task.progress_mode !== 'cumulative' || task.target_amount === null) return null;
  const rem = Math.round((task.target_amount - task.today_total_delta) * 100) / 100;
  return rem > 0 ? rem : 0;
}

function canQuickComplete(task: TodayTaskView): boolean {
  if (task.completed) return false;
  if (task.progress_mode === 'habit') return true;
  if (task.progress_mode === 'cumulative') {
    const rem = getRemainingDelta(task);
    return rem !== null && rem > 0;
  }
  return false;
}

function mainKeyboard(miniAppUrl: string | null): TelegramInlineKeyboardMarkup {
  const rows: TelegramInlineKeyboardMarkup['inline_keyboard'] = [];
  if (isSafeHttpsUrl(miniAppUrl)) {
    rows.push([{ text: `🚀 ${APP_NAME} Mini App ni ochish`, web_app: { url: miniAppUrl.trim() } }]);
  }
  rows.push([
    { text: '📋 Bugungi vazifalar', callback_data: 'goaly:today' },
    { text: '🎯 Maqsadlar', callback_data: 'goaly:goals' },
  ]);
  rows.push([
    { text: '📊 Statistika', callback_data: 'goaly:stats' },
    { text: '✨ AI Murabbiy', callback_data: 'goaly:coach' },
  ]);
  rows.push([
    { text: '⚙️ Sozlamalar', callback_data: 'goaly:settings' },
    { text: '❓ Yordam', callback_data: 'goaly:help' },
  ]);
  return { inline_keyboard: rows };
}

function todayKeyboard(items: readonly TodayTaskView[], miniAppUrl: string | null): TelegramInlineKeyboardMarkup {
  const rows: TelegramInlineKeyboardMarkup['inline_keyboard'] = [];
  if (isSafeHttpsUrl(miniAppUrl)) {
    rows.push([{ text: `🚀 ${APP_NAME} Mini App ni ochish`, web_app: { url: miniAppUrl.trim() } }]);
  }
  for (const task of items.filter(canQuickComplete).slice(0, 5)) {
    const rem = getRemainingDelta(task);
    const suffix =
      task.progress_mode === 'cumulative' && rem !== null
        ? ` (+${formatNum(rem)}${task.unit ? ` ${task.unit}` : ''})`
        : '';
    rows.push([{ text: `✅ ${truncate(task.title)}${suffix}`, callback_data: `goaly:done:${task.id}` }]);
  }
  rows.push([
    { text: '🔄 Yangilash', callback_data: 'goaly:today' },
    { text: '🎯 Maqsadlar', callback_data: 'goaly:goals' },
    { text: '📊 Statistika', callback_data: 'goaly:stats' },
  ]);
  return { inline_keyboard: rows };
}

function settingsKeyboard(
  user: { reminder_enabled: boolean; weekly_summary_enabled: boolean },
  miniAppUrl: string | null,
): TelegramInlineKeyboardMarkup {
  const rows: TelegramInlineKeyboardMarkup['inline_keyboard'] = [];
  if (isSafeHttpsUrl(miniAppUrl)) {
    rows.push([{ text: `🚀 ${APP_NAME} Mini App ni ochish`, web_app: { url: miniAppUrl.trim() } }]);
  }
  rows.push([
    {
      text: user.reminder_enabled ? '🔕 Kunlik eslatmani o‘chirish' : '🔔 Kunlik eslatmani yoqish',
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

function formatTodayText(
  today: Awaited<ReturnType<typeof loadTodayTasks>>,
  banner?: string,
): string {
  const lines: string[] = [];
  if (banner) lines.push(banner, '');
  if (today.total === 0) {
    lines.push(
      `📋 Bugungi vazifalar (${today.date} · ${today.timezone})`,
      'Bugun uchun faol vazifa yo‘q. Mini App’da yangi maqsad yarating.',
    );
    return lines.join('\n');
  }
  const pct = Math.round((today.completed / today.total) * 100);
  lines.push(
    `📋 Bugungi vazifalar (${today.date} · ${today.timezone})`,
    `${renderBar(pct)} · ${today.completed}/${today.total} bajarilgan`,
    '',
  );
  for (const item of today.items.slice(0, 10)) {
    const mark = item.completed
      ? '✅'
      : item.partial
        ? '🟡'
        : item.skipped
          ? '⏭️'
          : item.is_overdue
            ? '⚠️'
            : '⬜';
    const metric =
      item.progress_mode === 'cumulative' && item.target_amount !== null
        ? ` — ${formatNum(item.today_total_delta)}/${formatNum(item.target_amount)}${item.unit ? ` ${item.unit}` : ''}`
        : '';
    lines.push(`${mark} ${item.title}${metric} (${item.goal_title})`);
  }
  if (today.items.some(canQuickComplete)) {
    lines.push('', '👇 Tezkor bajarish uchun pastdagi tugmani bosing:');
  }
  return lines.join('\n');
}

function formatHelpText(): string {
  return [
    `📘 ${APP_NAME} — Yordam`,
    '',
    'Mavjud buyruqlar:',
    '• /start — Profilni faollashtirish va asosiy xulosa',
    '• /app — Telegram Mini App’ni ochish',
    '• /today — Bugungi vazifalar va bir bosishda bajarish',
    '• /goals — Faol maqsadlar va progress',
    '• /stats — 7 kunlik statistika va seriya (streak)',
    '• /coach — Gemini AI shaxsiy murabbiy tahlili',
    '• /settings — Eslatmalar va haftalik xulosa sozlamalari',
    '• /help — Ushbu qo‘llanma',
    '',
    '💡 Oddiy gap ham yozishingiz mumkin (masalan: “Bugun 20 sahifa o‘qidim”) — AI vazifangizni topib tasdiqlash tugmasini chiqaradi.',
  ].join('\n');
}

function formatSettingsText(
  user: ReturnType<typeof toPublicUser>,
  banner?: string,
): string {
  const weekday = WEEKDAYS_UZ[(user.weekly_summary_weekday ?? 7) - 1] ?? 'Yakshanba';
  const lines: string[] = [];
  if (banner) lines.push(banner, '');
  lines.push(
    `⚙️ ${APP_NAME} — Sozlamalar`,
    '',
    `👤 Ism: ${user.first_name}`,
    `🌍 Til: ${user.language_code}`,
    `🕒 Vaqt zonasi: ${user.timezone}`,
    `🔔 Kunlik eslatma: ${user.reminder_enabled ? `Yoqilgan (${user.reminder_time_local})` : 'O‘chirilgan'}`,
    `📅 Haftalik xulosa: ${user.weekly_summary_enabled ? `Yoqilgan (${weekday})` : 'O‘chirilgan'}`,
  );
  return lines.join('\n');
}

async function upsertBotUser(db: D1Database, from: TelegramUserPayload, nowIso: string) {
  const id = Number(from.id);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const firstName = (String(from.first_name ?? '').trim() || 'User').slice(0, 100);
  const rawUser = typeof from.username === 'string' ? from.username.trim() : '';
  const username = rawUser && /^[A-Za-z0-9_]{3,64}$/.test(rawUser) ? rawUser : null;
  const rawLang = typeof from.language_code === 'string' ? from.language_code.trim() : '';
  const languageCode =
    rawLang && /^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{2,8})?$/.test(rawLang)
      ? rawLang.toLowerCase()
      : DEFAULT_LANGUAGE_CODE;

  const row = await createUserRepository(db).upsertFromTelegramUser({
    id: crypto.randomUUID(),
    telegram_id: id,
    first_name: firstName,
    username,
    language_code: languageCode,
    timezone: 'Asia/Tashkent',
    now: nowIso,
  });
  return row ? toPublicUser(row) : null;
}

export async function handleTelegramWebhookUpdate(
  update: TelegramUpdate,
  deps: {
    db: D1Database;
    botApi: TelegramBotApi;
    miniAppUrl: string | null;
    geminiClient?: GeminiClient | null;
    adminTelegramIds?: string | null;
    now?: Date;
  },
): Promise<WebhookHandleResult> {
  const now = deps.now ?? new Date();
  const nowIso = now.toISOString();
  const { db, botApi, miniAppUrl, geminiClient = null, adminTelegramIds = null } = deps;

  // 1. Telegram Stars Pre-Checkout Query (must respond within 10 seconds)
  if (update.pre_checkout_query?.id) {
    const pq = update.pre_checkout_query;
    const parsed = parseStarsPayload(pq.invoice_payload);
    const plan = parsed ? getProPlan(parsed.planId) : undefined;
    const valid = Boolean(
      parsed && plan && pq.currency === 'XTR' && pq.total_amount === plan.stars_price,
    );
    if (botApi.answerPreCheckoutQuery) {
      await botApi.answerPreCheckoutQuery({
        pre_checkout_query_id: pq.id,
        ok: valid,
        ...(valid ? {} : { error_message: 'To‘lov ma’lumotlari yaroqsiz. Qayta urinib ko‘ring.' }),
      });
    }
    return {
      handled: true,
      kind: 'pre_checkout_query',
      action: valid ? 'stars:pre_checkout_ok' : 'stars:pre_checkout_rejected',
    };
  }

  if (update.message?.chat?.id && update.message.from) {
    const user = await upsertBotUser(db, update.message.from, nowIso);
    if (!user) return { handled: false, ignored: true };
    const chatId = update.message.chat.id;

    // 2. Telegram Stars Successful Payment fulfillment (idempotent via charge_id)
    if (update.message.successful_payment) {
      const sp = update.message.successful_payment;
      const parsed = parseStarsPayload(sp.invoice_payload);
      const plan = parsed ? getProPlan(parsed.planId) : undefined;
      if (parsed && plan && sp.currency === 'XTR' && sp.total_amount === plan.stars_price) {
        const billingRepo = createBillingRepository(db);
        const inserted = await billingRepo.recordPaymentIdempotent({
          id: crypto.randomUUID(),
          userId: parsed.userId,
          provider: 'telegram_stars',
          planId: plan.id,
          currency: sp.currency,
          amount: sp.total_amount,
          daysGranted: plan.duration_days,
          telegramChargeId: sp.telegram_payment_charge_id,
          invoicePayload: sp.invoice_payload,
          now: nowIso,
        });
        if (inserted) {
          await createUserRepository(db).extendProDays(parsed.userId, plan.duration_days, nowIso);
        }
        await botApi.sendMessage({
          chat_id: chatId,
          text: [
            `👑 Rahmat, ${user.first_name}! To‘lovingiz muvaffaqiyatli qabul qilindi.`,
            '',
            `✅ ${plan.title} (${plan.duration_days} kun) faollashtirildi!`,
            'Endi cheksiz maqsadlar va cheksiz Gemini AI murabbiydan foydalanishingiz mumkin 🚀',
          ].join('\n'),
          reply_markup: mainKeyboard(miniAppUrl),
        });
        return {
          handled: true,
          kind: 'message',
          action: 'stars:successful_payment',
          user_id: user.id,
        };
      }
    }

    const { command, args } = parseCommand(update.message.text);
    const goalRepo = createGoalRepository(db);
    const checkInRepo = createCheckInRepository(db);

    if (command === '/myid') {
      await botApi.sendMessage({
        chat_id: chatId,
        text: `🆔 Sizning Telegram ID raqamingiz: ${user.telegram_id}\n\nAgar karta/Click orqali GOALY PRO olayotgan bo‘lsangiz, shu raqamni adminga yuboring.`,
      });
      return { handled: true, kind: 'message', action: '/myid', user_id: user.id };
    }

    if (command === '/admin') {
      if (!isAdminTelegramId(user.telegram_id, adminTelegramIds)) {
        await botApi.sendMessage({
          chat_id: chatId,
          text: '⛔ Bu buyruq faqat loyiha egasi (admin) uchun mavjud.',
        });
        return { handled: true, kind: 'message', action: '/admin:denied', user_id: user.id };
      }
      const { date } = getLocalDateParts(now, 'Asia/Tashkent');
      const s = await createBillingRepository(db).getAdminDashboardStats(date, nowIso);
      const topLines =
        s.top_goals.length > 0
          ? s.top_goals.map((g, i) => `   ${i + 1}. ${g.title} (${g.count} ta)`).join('\n')
          : '   Hali maqsadlar yo‘q';
      await botApi.sendMessage({
        chat_id: chatId,
        text: [
          `📊 ${APP_NAME} — FOUNDER ADMIN (${date})`,
          '',
          `👥 Jami foydalanuvchilar: ${s.total_users} (bugun +${s.new_today})`,
          `🔥 Bugun faol (DAU): ${s.dau_today}`,
          `👑 Faol PRO foydalanuvchilar: ${s.pro_users}`,
          `💳 To‘lovlar: ${s.payments_count} ta (⭐ ${s.total_stars} Stars)`,
          '',
          `🎯 Faol maqsadlar: ${s.active_goals}`,
          `📓 Kundalik sahifalar: ${s.diary_entries}`,
          `🤝 Challenge’lar: ${s.challenges}`,
          `🎁 Referrallar: ${s.referrals}`,
          '',
          '🏆 TOP-5 mashhur rejalar:',
          topLines,
          '',
          '⚙️ Admin buyruqlari:',
          '/grantpro <telegram_id> <kun> — PRO yoqish',
          '/revokepro <telegram_id> — PRO o‘chirish',
        ].join('\n'),
      });
      return { handled: true, kind: 'message', action: '/admin', user_id: user.id };
    }

    if (command === '/grantpro') {
      if (!isAdminTelegramId(user.telegram_id, adminTelegramIds)) {
        await botApi.sendMessage({ chat_id: chatId, text: '⛔ Ruxsat yo‘q.' });
        return { handled: true, kind: 'message', action: '/grantpro:denied', user_id: user.id };
      }
      const tokens = args.split(/\s+/).filter(Boolean);
      const targetTgId = Number(tokens[0]);
      const days = tokens[1] ? Number(tokens[1]) : 30;
      if (!Number.isSafeInteger(targetTgId) || targetTgId <= 0 || !Number.isInteger(days) || days < 1 || days > 3650) {
        await botApi.sendMessage({
          chat_id: chatId,
          text: 'Foydalanish: /grantpro <telegram_id> <kun>\nMasalan: /grantpro 123456789 30',
        });
        return { handled: true, kind: 'message', action: '/grantpro:usage', user_id: user.id };
      }
      const userRepo = createUserRepository(db);
      const targetRow = await userRepo.findByTelegramId(targetTgId);
      if (!targetRow) {
        await botApi.sendMessage({
          chat_id: chatId,
          text: `❌ Telegram ID ${targetTgId} bazada topilmadi. Avval foydalanuvchi botga /start bosishi kerak.`,
        });
        return { handled: true, kind: 'message', action: '/grantpro:not_found', user_id: user.id };
      }
      const targetId = String(targetRow.id);
      const updated = await userRepo.extendProDays(targetId, days, nowIso);
      await createBillingRepository(db).recordPaymentIdempotent({
        id: crypto.randomUUID(),
        userId: targetId,
        provider: 'manual_admin',
        planId: days >= 300 ? 'pro_yearly' : 'pro_monthly',
        currency: 'UZS',
        amount: 0,
        daysGranted: days,
        telegramChargeId: null,
        invoicePayload: `admin:${user.telegram_id}:${days}`,
        now: nowIso,
      });
      try {
        await botApi.sendMessage({
          chat_id: targetTgId,
          text: `👑 Tabriklaymiz! Sizga +${days} kun GOALY PRO faollashtirildi!\n\nEndi cheksiz maqsadlar va cheksiz AI murabbiydan foydalanishingiz mumkin 🚀`,
          reply_markup: mainKeyboard(miniAppUrl),
        });
      } catch {
        // Non-fatal if user blocked bot
      }
      await botApi.sendMessage({
        chat_id: chatId,
        text: `✅ ${String(targetRow.first_name)} (${targetTgId}) uchun +${days} kun GOALY PRO yoqildi!\nAmal qilish muddati: ${String(updated?.pro_until ?? '').slice(0, 10)}`,
      });
      return { handled: true, kind: 'message', action: '/grantpro', user_id: user.id };
    }

    if (command === '/revokepro') {
      if (!isAdminTelegramId(user.telegram_id, adminTelegramIds)) {
        await botApi.sendMessage({ chat_id: chatId, text: '⛔ Ruxsat yo‘q.' });
        return { handled: true, kind: 'message', action: '/revokepro:denied', user_id: user.id };
      }
      const targetTgId = Number(args.trim());
      if (!Number.isSafeInteger(targetTgId) || targetTgId <= 0) {
        await botApi.sendMessage({ chat_id: chatId, text: 'Foydalanish: /revokepro <telegram_id>' });
        return { handled: true, kind: 'message', action: '/revokepro:usage', user_id: user.id };
      }
      const userRepo = createUserRepository(db);
      const targetRow = await userRepo.findByTelegramId(targetTgId);
      if (!targetRow) {
        await botApi.sendMessage({ chat_id: chatId, text: `❌ Telegram ID ${targetTgId} topilmadi.` });
        return { handled: true, kind: 'message', action: '/revokepro:not_found', user_id: user.id };
      }
      await userRepo.revokePro(String(targetRow.id), nowIso);
      await botApi.sendMessage({
        chat_id: chatId,
        text: `✅ ${String(targetRow.first_name)} (${targetTgId}) uchun GOALY PRO to‘xtatildi.`,
      });
      return { handled: true, kind: 'message', action: '/revokepro', user_id: user.id };
    }

    if (command === '/start') {
      let deepLinkBanner = '';

      if (args.toLowerCase().startsWith('ref_')) {
        const refCode = args.slice(4).trim().toUpperCase();
        if (refCode.length >= 4) {
          const userRepo = createUserRepository(db);
          const growthRepo = createGrowthRepository(db);
          const referrer = await userRepo.findByReferralCode(refCode);
          if (referrer && String(referrer.id) !== user.id) {
            const recorded = await growthRepo.recordReferralAtomic({
              id: crypto.randomUUID(),
              referrerUserId: String(referrer.id),
              referredUserId: user.id,
              now: nowIso,
            });
            if (recorded) {
              await Promise.all([
                userRepo.extendProDays(String(referrer.id), PRO_DAYS_PER_FRIEND, nowIso),
                userRepo.extendProDays(user.id, PRO_DAYS_FOR_INVITED_FRIEND, nowIso),
              ]);
              deepLinkBanner = `🎁 Do‘stingiz taklifi qabul qilindi! Sizga +${PRO_DAYS_FOR_INVITED_FRIEND} kun GOALY PRO sovg‘a qilindi.`;
              const refTgId = Number(referrer.telegram_id);
              if (Number.isSafeInteger(refTgId) && refTgId > 0) {
                try {
                  await botApi.sendMessage({
                    chat_id: refTgId,
                    text: `🎉 Do‘stingiz ${user.first_name} sizning havolangiz orqali qo‘shildi! Sizga +${PRO_DAYS_PER_FRIEND} kun GOALY PRO qo‘shildi 👑`,
                  });
                } catch {
                  // Ignore if referrer blocked bot
                }
              }
            }
          }
        }
      } else if (args.toLowerCase().startsWith('chal_')) {
        const chalCode = args.slice(5).trim().toUpperCase();
        if (chalCode.length >= 4) {
          const chalRepo = createChallengeRepository(db);
          const ch = await chalRepo.findByCode(chalCode);
          if (ch) {
            const joined = await chalRepo.joinChallenge({
              challengeId: String(ch.id),
              userId: user.id,
              displayName: (user.full_name || user.first_name).trim().slice(0, 80),
              now: nowIso,
            });
            deepLinkBanner = `🤝 Siz «${String(ch.title)}» (${Number(ch.target_days)} kun) challenge’iga qo‘shildingiz! Mini App → Maqsadlar → Challenge bo‘limida birga boshlang 🔥`;
            if (joined.joined && String(ch.creator_user_id) !== user.id) {
              const creator = await createUserRepository(db).findById(String(ch.creator_user_id));
              const creatorTgId = Number(creator?.telegram_id ?? 0);
              if (Number.isSafeInteger(creatorTgId) && creatorTgId > 0) {
                try {
                  await botApi.sendMessage({
                    chat_id: creatorTgId,
                    text: `🤝 ${user.first_name} sizning «${String(ch.title)}» challenge’ingizga qo‘shildi! Birga g‘alaba qozoning 🔥`,
                  });
                } catch {
                  // Ignore if creator blocked bot
                }
              }
            }
          }
        }
      }

      const [today, goals, checkIns] = await Promise.all([
        loadTodayTasks(db, user.id, user.timezone, now),
        goalRepo.listAllNonArchivedForUser(user.id),
        checkInRepo.listAllActiveByUser(user.id),
      ]);
      const activeGoals = goals.filter((g) => g.status === 'active').length;
      const completedGoals = goals.filter((g) => g.status === 'completed').length;
      const streak = computeStreakDays(checkIns, today.date);
      const pct = today.total > 0 ? Math.round((today.completed / today.total) * 100) : 0;
      const openHint = isSafeHttpsUrl(miniAppUrl)
        ? 'Pastdagi tugma orqali yangilangan Mini App’ni oching yoki bot menyusidan foydalaning.'
        : 'Mini App havolasi sozlanmagan. Hozircha /today, /goals va /stats orqali davom eting.';

      await botApi.sendMessage({
        chat_id: chatId,
        text: [
          `Assalomu alaykum, ${user.first_name}! ${APP_NAME} ga xush kelibsiz.`,
          ...(deepLinkBanner ? ['', deepLinkBanner] : []),
          '',
          `📊 Bugungi holat: ${renderBar(pct)} (${today.completed}/${today.total})`,
          `🎯 Faol maqsadlar: ${activeGoals} · Yakunlangan: ${completedGoals}`,
          `🔥 Joriy seriya: ${streak.current_days} kun`,
          `🕒 Vaqt zonangiz: ${user.timezone} · Eslatmalar: ${user.reminder_enabled ? user.reminder_time_local : 'o‘chirilgan'}`,
          '',
          openHint,
          '',
          'Buyruqlar: /today · /goals · /stats · /settings · /app · /help',
        ].join('\n'),
        reply_markup: mainKeyboard(miniAppUrl),
      });
      return { handled: true, kind: 'message', action: '/start', user_id: user.id };
    }

    if (command === '/today') {
      const today = await loadTodayTasks(db, user.id, user.timezone, now);
      await botApi.sendMessage({
        chat_id: chatId,
        text: formatTodayText(today),
        reply_markup: todayKeyboard(today.items, miniAppUrl),
      });
      return { handled: true, kind: 'message', action: '/today', user_id: user.id };
    }

    if (command === '/goals') {
      const { date } = getLocalDateParts(now, user.timezone);
      const { items } = await goalRepo.listForUser(user.id, { status: 'active', limit: 10 });
      const text = items.length
        ? [
            `🎯 Faol maqsadlar (${items.length} ta)`,
            '',
            ...items.slice(0, 8).flatMap((g) => {
              const meta = GOAL_TYPE_META[String(g.goal_type)] ?? GOAL_TYPE_META.custom!;
              const pct = computeGoalProgressPercent(g);
              const days = computeDaysRemaining(String(g.deadline_date), date);
              const daysLabel =
                days < 0
                  ? `${Math.abs(days)} kun kechikdi`
                  : days === 0
                    ? 'muddat bugun'
                    : `${days} kun qoldi`;
              return [
                `${meta.icon} ${String(g.title)}`,
                `   ${renderBar(pct)} · ${formatNum(Number(g.current_value))}/${formatNum(Number(g.target_value))} ${String(g.unit)}`,
                `   ${String(g.deadline_date)} (${daysLabel})`,
                '',
              ];
            }),
          ]
            .join('\n')
            .trimEnd()
        : '🎯 Faol maqsadlar\n\nHozircha faol maqsadingiz yo‘q. Mini App’da birinchi maqsadingizni yarating!';

      await botApi.sendMessage({
        chat_id: chatId,
        text,
        reply_markup: mainKeyboard(miniAppUrl),
      });
      return { handled: true, kind: 'message', action: '/goals', user_id: user.id };
    }

    if (command === '/stats') {
      const [today, goals, checkIns] = await Promise.all([
        loadTodayTasks(db, user.id, user.timezone, now),
        goalRepo.listAllNonArchivedForUser(user.id),
        checkInRepo.listAllActiveByUser(user.id),
      ]);
      const activeGoals = goals.filter((g) => g.status === 'active').length;
      const completedGoals = goals.filter((g) => g.status === 'completed').length;
      const streak = computeStreakDays(checkIns, today.date);
      const pct = today.total > 0 ? Math.round((today.completed / today.total) * 100) : 0;

      await botApi.sendMessage({
        chat_id: chatId,
        text: [
          `📊 ${APP_NAME} — Statistika`,
          `🕒 Vaqt zonasi: ${user.timezone}`,
          '',
          `📋 Bugun: ${renderBar(pct)} (${today.completed}/${today.total})`,
          `🔥 Joriy seriya: ${streak.current_days} kun`,
          `✅ To‘liq kunlar: ${streak.done_days} · Qisman: ${streak.partial_days}`,
          `🎯 Maqsadlar: ${activeGoals} faol · ${completedGoals} yakunlangan`,
        ].join('\n'),
        reply_markup: mainKeyboard(miniAppUrl),
      });
      return { handled: true, kind: 'message', action: '/stats', user_id: user.id };
    }

    if (command === '/settings') {
      await botApi.sendMessage({
        chat_id: chatId,
        text: formatSettingsText(user),
        reply_markup: settingsKeyboard(user, miniAppUrl),
      });
      return { handled: true, kind: 'message', action: '/settings', user_id: user.id };
    }

    if (command === '/app') {
      const text = isSafeHttpsUrl(miniAppUrl)
        ? `🚀 ${user.first_name}, ${APP_NAME} Mini App’ni ochish uchun pastdagi tugmani bosing.`
        : `🚀 ${user.first_name}, ${APP_NAME} Mini App URL hali sozlanmagan.`;
      await botApi.sendMessage({
        chat_id: chatId,
        text,
        reply_markup: mainKeyboard(miniAppUrl),
      });
      return { handled: true, kind: 'message', action: '/app', user_id: user.id };
    }

    if (command === '/coach') {
      const advice = await generateAiCoachAdvice({
        db,
        user,
        focus: 'daily',
        geminiClient,
        now,
      });
      const text = [
        `✨ ${advice.headline}`,
        '',
        advice.summary,
        '',
        '📌 Bugungi asosiy qadamlar:',
        ...advice.action_items.map((item, idx) => `${idx + 1}. ${item}`),
        '',
        `💬 ${advice.encouragement}`,
      ].join('\n');
      await botApi.sendMessage({
        chat_id: chatId,
        text,
        reply_markup: mainKeyboard(miniAppUrl),
      });
      return { handled: true, kind: 'message', action: '/coach', user_id: user.id };
    }

    if (command === '/help') {
      await botApi.sendMessage({
        chat_id: chatId,
        text: formatHelpText(),
        reply_markup: mainKeyboard(miniAppUrl),
      });
      return { handled: true, kind: 'message', action: '/help', user_id: user.id };
    }

    // Free-text natural language understanding via Gemini AI (when text is not a slash command)
    if (!command && typeof update.message.text === 'string' && update.message.text.trim().length > 0 && geminiClient) {
      const [today, goalRows] = await Promise.all([
        loadTodayTasks(db, user.id, user.timezone, now),
        goalRepo.listAllNonArchivedForUser(user.id),
      ]);
      const activeGoals = goalRows
        .filter((g) => String(g.status) === 'active')
        .map((g) => ({
          id: String(g.id),
          title: String(g.title),
          metric_mode: String(g.metric_mode) as MetricMode,
          unit: String(g.unit),
          current_value: Number(g.current_value ?? 0),
          target_value: Number(g.target_value ?? 0),
        }));
      const nlu = await parseBotFreeText({
        text: update.message.text,
        userFirstName: user.first_name,
        todayDate: today.date,
        activeGoals,
        todayTasks: today.items.map((item) => ({
          id: item.id,
          goal_id: item.goal_id,
          title: item.title,
          progress_mode: item.progress_mode,
          target_amount: item.target_amount,
          unit: item.unit,
        })),
        geminiClient,
      });

      if (nlu?.intent === 'check_in') {
        await botApi.sendMessage({
          chat_id: chatId,
          text: nlu.confirmation_text,
          reply_markup: {
            inline_keyboard: [
              [
                { text: '✅ Tasdiqlash', callback_data: nlu.callback_data },
                { text: '❌ Bekor qilish', callback_data: 'g:x' },
              ],
            ],
          },
        });
        return { handled: true, kind: 'message', action: 'ai:nlu_confirm', user_id: user.id };
      }

      if (nlu?.intent === 'coach_reply' || nlu?.intent === 'create_goal_hint') {
        await botApi.sendMessage({
          chat_id: chatId,
          text: `✨ ${nlu.reply}`,
          reply_markup: mainKeyboard(miniAppUrl),
        });
        return { handled: true, kind: 'message', action: `ai:${nlu.intent}`, user_id: user.id };
      }
    }

    await botApi.sendMessage({
      chat_id: chatId,
      text: 'Buyruq tanilmadi. Mini App uchun /app, bugungi vazifalar uchun /today, AI murabbiy uchun /coach yoki yordam uchun /help yuboring.',
      reply_markup: mainKeyboard(miniAppUrl),
    });
    return { handled: true, kind: 'message', action: 'fallback', user_id: user.id };
  }

  if (update.callback_query?.id && update.callback_query.from) {
    const cb = update.callback_query;
    const user = await upsertBotUser(db, cb.from!, nowIso);
    if (!user) return { handled: false, ignored: true };
    const chatId = cb.message?.chat?.id ?? cb.from!.id;
    const data = String(cb.data ?? '');

    if (data === 'goaly:today') {
      const today = await loadTodayTasks(db, user.id, user.timezone, now);
      await botApi.answerCallbackQuery({ callback_query_id: cb.id });
      await botApi.sendMessage({
        chat_id: chatId,
        text: formatTodayText(today),
        reply_markup: todayKeyboard(today.items, miniAppUrl),
      });
      return { handled: true, kind: 'callback_query', action: 'goaly:today', user_id: user.id };
    }

    if (
      data === 'goaly:goals' ||
      data === 'goaly:stats' ||
      data === 'goaly:coach' ||
      data === 'goaly:settings' ||
      data === 'goaly:help'
    ) {
      const syntheticCommand = `/${data.slice('goaly:'.length)}`;
      await botApi.answerCallbackQuery({ callback_query_id: cb.id });
      await handleTelegramWebhookUpdate(
        { message: { chat: { id: chatId }, from: cb.from, text: syntheticCommand } },
        deps,
      );
      return { handled: true, kind: 'callback_query', action: data, user_id: user.id };
    }

    if (data === 'g:x') {
      await botApi.answerCallbackQuery({ callback_query_id: cb.id, text: 'Bekor qilindi' });
      await botApi.sendMessage({
        chat_id: chatId,
        text: '❌ Qayd bekor qilindi. Kerak bo‘lsa yangi xabar yozing yoki /today dan foydalaning.',
        reply_markup: mainKeyboard(miniAppUrl),
      });
      return { handled: true, kind: 'callback_query', action: 'ai:cancel', user_id: user.id };
    }

    if (data.startsWith('g:c:')) {
      const decoded = decodeAiCheckInCallback(data);
      if (!decoded) {
        await botApi.answerCallbackQuery({ callback_query_id: cb.id, text: 'Qayd ma’lumoti noto‘g‘ri' });
        return { handled: true, kind: 'callback_query', action: 'ai:checkin_invalid', user_id: user.id };
      }

      const goalRepo = createGoalRepository(db);
      const taskRepo = createTaskRepository(db);
      const checkInRepo = createCheckInRepository(db);
      const { date } = getLocalDateParts(now, user.timezone);

      let goalRow: D1Row | null = null;
      let taskRow: D1Row | null = null;

      if (decoded.targetKind === 't') {
        taskRow = await taskRepo.findByIdForUser(user.id, decoded.targetId);
        if (taskRow) {
          goalRow = await goalRepo.findByIdForUser(user.id, String(taskRow.goal_id));
        }
      } else {
        goalRow = await goalRepo.findByIdForUser(user.id, decoded.targetId);
      }

      if (!goalRow) {
        await botApi.answerCallbackQuery({
          callback_query_id: cb.id,
          text: 'Maqsad yoki vazifa topilmadi',
        });
        return { handled: true, kind: 'callback_query', action: 'ai:checkin_not_found', user_id: user.id };
      }

      const mode: MetricMode = taskRow
        ? (String(taskRow.progress_mode) as MetricMode)
        : (String(goalRow.metric_mode) as MetricMode);
      const payload = {
        task_id: taskRow ? String(taskRow.id) : null,
        status: decoded.status,
        value_delta: mode === 'cumulative' && decoded.status !== 'skipped' ? decoded.value : null,
        recorded_value: mode === 'measurement' && decoded.status === 'done' ? decoded.value : null,
        note: null,
        occurred_on: date,
        idempotency_key: crypto.randomUUID(),
      };
      const validated = createModeScopedCheckInSchema(mode).safeParse(payload);
      if (!validated.success) {
        await botApi.answerCallbackQuery({
          callback_query_id: cb.id,
          text: 'Qiymat maqsad turiga mos emas',
        });
        return { handled: true, kind: 'callback_query', action: 'ai:checkin_invalid_payload', user_id: user.id };
      }

      const inserted = await checkInRepo.insertAtomicForUser({
        id: crypto.randomUUID(),
        user_id: user.id,
        goal_id: String(goalRow.id),
        task_id: validated.data.task_id,
        task_title_snapshot: taskRow ? String(taskRow.title) : null,
        entry_type: mode,
        occurred_on: validated.data.occurred_on,
        status: validated.data.status,
        value_delta: validated.data.value_delta,
        recorded_value: validated.data.recorded_value,
        note: validated.data.note,
        idempotency_key: `tgcb-${cb.id}`,
        created_at: nowIso,
        updated_at: nowIso,
      });

      const updatedGoal = await goalRepo.recomputeCurrentValueAtomic(user.id, String(goalRow.id), {
        now: nowIso,
      });
      const pct = updatedGoal ? computeGoalProgressPercent(updatedGoal) : 0;
      const targetLabel = taskRow ? String(taskRow.title) : String(goalRow.title);

      await botApi.answerCallbackQuery({
        callback_query_id: cb.id,
        text: inserted.inserted ? 'Progress saqlandi ✅' : 'Avval saqlangan ✅',
      });
      await botApi.sendMessage({
        chat_id: chatId,
        text: [
          `✅ “${targetLabel}” uchun qayd saqlandi!`,
          `🎯 ${String(goalRow.title)}: ${renderBar(pct)}`,
        ].join('\n'),
        reply_markup: mainKeyboard(miniAppUrl),
      });
      return { handled: true, kind: 'callback_query', action: 'ai:checkin_confirmed', user_id: user.id };
    }

    if (data === 'goaly:toggle_reminder' || data === 'goaly:toggle_weekly') {
      const userRepo = createUserRepository(db);
      const patch =
        data === 'goaly:toggle_reminder'
          ? { reminder_enabled: !user.reminder_enabled }
          : { weekly_summary_enabled: !user.weekly_summary_enabled };
      const updatedRow = await userRepo.updateSettings(user.id, patch, nowIso);
      const updated = updatedRow ? toPublicUser(updatedRow) : user;
      const statusText =
        data === 'goaly:toggle_reminder'
          ? updated.reminder_enabled
            ? '🔔 Kunlik eslatmalar yoqildi.'
            : '🔕 Kunlik eslatmalar o‘chirildi.'
          : updated.weekly_summary_enabled
            ? '📅 Haftalik xulosa yoqildi.'
            : '🔕 Haftalik xulosa o‘chirildi.';

      await botApi.answerCallbackQuery({ callback_query_id: cb.id, text: statusText });
      await botApi.sendMessage({
        chat_id: chatId,
        text: formatSettingsText(updated, statusText),
        reply_markup: settingsKeyboard(updated, miniAppUrl),
      });
      return { handled: true, kind: 'callback_query', action: data, user_id: user.id };
    }

    if (data.startsWith('goaly:done:')) {
      const taskId = data.slice('goaly:done:'.length).trim();
      if (!uuidSchema.safeParse(taskId).success) {
        await botApi.answerCallbackQuery({
          callback_query_id: cb.id,
          text: 'Vazifa identifikatori noto‘g‘ri',
        });
        return { handled: true, kind: 'callback_query', action: 'goaly:done:invalid', user_id: user.id };
      }

      const todayBefore = await loadTodayTasks(db, user.id, user.timezone, now);
      const task = todayBefore.items.find((item) => item.id === taskId);
      if (!task) {
        await botApi.answerCallbackQuery({
          callback_query_id: cb.id,
          text: 'Vazifa bugungi ro‘yxatda topilmadi',
        });
        return { handled: true, kind: 'callback_query', action: 'goaly:done:not_found', user_id: user.id };
      }

      if (task.completed) {
        await botApi.answerCallbackQuery({
          callback_query_id: cb.id,
          text: 'Bu vazifa bugun allaqachon bajarilgan ✅',
        });
        return { handled: true, kind: 'callback_query', action: 'goaly:done:already_done', user_id: user.id };
      }

      if (!canQuickComplete(task)) {
        await botApi.answerCallbackQuery({
          callback_query_id: cb.id,
          text: 'Aniq qiymatni Mini App ichida kiriting',
        });
        await botApi.sendMessage({
          chat_id: chatId,
          text: `📝 “${task.title}” uchun aniq qiymatni Mini App ichida kiriting.`,
          reply_markup: mainKeyboard(miniAppUrl),
        });
        return { handled: true, kind: 'callback_query', action: 'goaly:done:needs_input', user_id: user.id };
      }

      const remaining = getRemainingDelta(task);
      const checkInRepo = createCheckInRepository(db);
      const goalRepo = createGoalRepository(db);

      const inserted = await checkInRepo.insertAtomicForUser({
        id: crypto.randomUUID(),
        user_id: user.id,
        goal_id: task.goal_id,
        task_id: task.id,
        task_title_snapshot: task.title,
        entry_type: task.progress_mode,
        occurred_on: todayBefore.date,
        status: 'done',
        value_delta: task.progress_mode === 'cumulative' ? remaining : null,
        recorded_value: null,
        note: null,
        idempotency_key: crypto.randomUUID(),
        created_at: nowIso,
        updated_at: nowIso,
      });

      if (!inserted.inserted) {
        await botApi.answerCallbackQuery({
          callback_query_id: cb.id,
          text: 'Vazifani saqlab bo‘lmadi',
        });
        return { handled: true, kind: 'callback_query', action: 'goaly:done:conflict', user_id: user.id };
      }

      const updatedGoal = await goalRepo.recomputeCurrentValueAtomic(user.id, task.goal_id, {
        now: nowIso,
      });
      const pct = updatedGoal ? computeGoalProgressPercent(updatedGoal) : 0;
      const todayAfter = await loadTodayTasks(db, user.id, user.timezone, now);

      await botApi.answerCallbackQuery({ callback_query_id: cb.id, text: 'Progress saqlandi ✅' });
      await botApi.sendMessage({
        chat_id: chatId,
        text: formatTodayText(todayAfter, `✅ “${task.title}” bajarildi! Maqsad progressi: ${pct}%`),
        reply_markup: todayKeyboard(todayAfter.items, miniAppUrl),
      });
      return { handled: true, kind: 'callback_query', action: 'goaly:done', user_id: user.id };
    }

    await botApi.answerCallbackQuery({ callback_query_id: cb.id, text: 'Noma‘lum amal' });
    return { handled: true, kind: 'callback_query', action: 'unknown', user_id: user.id };
  }

  return { handled: false, ignored: true };
}
