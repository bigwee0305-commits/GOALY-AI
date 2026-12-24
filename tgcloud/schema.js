import { boolean, check, index, integer, json, sql, table, text, uniqueIndex } from 'sdk/db';

/**
 * GOALY AI — Telegram Serverless SQLite Schema (`tgcloud/schema.js`)
 *
 * Muhim arxitektura va runtime qoidalari (@tgcloud/cli@0.3.0 rasmiy hujjatiga ko'ra):
 * 1. Foreign keys mavjud emas (`PRAGMA foreign_keys = OFF`; `.references()` / `foreignKey()`
 *    deklaratsiyasi deploy paytida xato otadi). User ownership, parent-child yaxlitligi va
 *    soft-delete amallari repository/service qatlamida majburiy bajariladi.
 * 2. `db.transaction()` SDK v0.3.0 da mavjud emas — ko'p bosqichli SQL operatsiyalari atomar
 *    deb faraz qilinmaydi. `cache` volatile bo'lgani uchun `cache.add` HECH QACHON ma'lumotlar
 *    yaxlitligi uchun mutex yoki transaction o'rnida ishlatilmaydi (faqat best-effort optimizatsiya).
 * 3. Concurrency va progress yaxlitligi qoidalari (Phase 3 repository qatlami uchun majburiy):
 *    - Check-in yaratish, parent ownership + `deleted_at IS NULL` tekshiruvi va idempotency
 *      bitta atomar SQL statement orqali bajariladi (`INSERT INTO check_ins (...) SELECT ...
 *      ON CONFLICT (user_id, idempotency_key) DO NOTHING RETURNING *`).
 *    - `goals.current_value_x100` faqat cached qiymat; u HECH QACHON incremental delta bilan
 *      (`current_value_x100 + delta`) yangilanmaydi. Progress Source of Truth (`check_ins`,
 *      `voided_at IS NULL`) dan bitta atomar correlated-subquery `UPDATE goals ...` orqali
 *      qayta hisoblanadi va shu query `goals.deleted_at IS NULL` ni ham tekshiradi.
 *    - `goals.version` ko'p bosqichli transaction o'rnini bosmaydi; u faqat parallel tahrir va
 *      reja qayta hisoblash uchun ichki optimistic-concurrency hisoblagichi sifatida saqlanadi.
 *    - Reminder claim (`pending -> processing`), fencing-token finalize (`locked_by`) va
 *      AT-MOST-ONCE stale lease reaper bitta shartli `UPDATE ... RETURNING *` bilan bajariladi.
 * 4. Pul va kasrli qiymatlar IEEE-754 float xatosini oldini olish uchun ×100 scaled `INTEGER`
 *    ustunlarida (`*_x100`) saqlanadi (masalan, 123.45 → 12345; JS safe int chegarasi ±99_999_999_999_999).
 * 5. Barcha UTC timestamp ustunlari yagona kanonik 24-belgili `YYYY-MM-DDTHH:mm:ss.sssZ`
 *    (`new Date().toISOString()`) formatida, foydalanuvchi kalendar sanalari esa IANA timezone'idagi
 *    `YYYY-MM-DD` formatida saqlanadi (SQLite leksikografik taqqoslash xronologik tartibga teng bo'lishi uchun).
 * 6. JSON maydonlar (`planning_config`, `metadata`, `scheduled_weekdays`) SQLite `TEXT` ustunida
 *    `json()` mode orqali saqlanadi. `scheduled_weekdays` elementlarining `1..7` oralig'i va
 *    takrorlanmasligi SQLite `CHECK` da subquerysiz tekshirilmaydi — service/validation qatlamida majburiy.
 * 7. SQLite triggerlari schema DSL da yo'q — `updated_at` har UPDATE da repository tomonidan yoziladi.
 * 8. Eslatma (cloud parser): `GLOB`, `substr`, `%`, `date(...)`, `json_valid(...)`, `json_type(...)`,
 *    `json_array_length(...)` funksiyalari lokal SQLite 3 da tekshirilgan, ammo Telegram Serverless cloud
 *    migration parseri bilan mosligi birinchi `npx tgcloud migrate --local --dry-run` da tasdiqlanishi shart.
 */

function sqlIsoDateCheck(col) {
  return sql`length(${col}) = 10 AND ${col} GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]' AND date(${col}) IS ${col}`;
}

function sqlNullableIsoDateCheck(col) {
  return sql`${col} IS NULL OR (${sqlIsoDateCheck(col)})`;
}

function sqlUtcIsoCheck(col) {
  return sql`length(${col}) = 24 AND ${col} GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]T[0-2][0-9]:[0-5][0-9]:[0-5][0-9].[0-9][0-9][0-9]Z' AND date(substr(${col}, 1, 10)) IS substr(${col}, 1, 10) AND substr(${col}, 12, 2) <= '23'`;
}

function sqlNullableUtcIsoCheck(col) {
  return sql`${col} IS NULL OR (${sqlUtcIsoCheck(col)})`;
}

/**
 * 1. users — Telegram foydalanuvchilari, til, IANA timezone va kunlik/haftalik eslatma sozlamalari
 */
export const users = table(
  'users',
  {
    id: text('id').primaryKey(),
    telegram_id: integer('telegram_id').notNull(),
    first_name: text('first_name').notNull(),
    username: text('username'),
    language_code: text('language_code').notNull().default('uz'),
    timezone: text('timezone').notNull().default('Asia/Tashkent'),
    reminder_enabled: boolean('reminder_enabled').notNull().default(true),
    reminder_time_local: text('reminder_time_local').notNull().default('09:00'),
    weekly_summary_enabled: boolean('weekly_summary_enabled').notNull().default(true),
    weekly_summary_weekday: integer('weekly_summary_weekday').notNull().default(7),
    last_active_at: text('last_active_at'),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (t) => ({
    uqTelegramId: uniqueIndex('uq_users_telegram_id').on(t.telegram_id),
    idxReminders: index('idx_users_reminders')
      .on(t.reminder_time_local, t.timezone)
      .where(sql`reminder_enabled = 1`),
    idxWeeklySummary: index('idx_users_weekly_summary')
      .on(t.weekly_summary_weekday, t.reminder_time_local, t.timezone)
      .where(sql`weekly_summary_enabled = 1`),
    chkIdNonempty: check('chk_users_id_nonempty', sql`length(trim(${t.id})) > 0`),
    chkTelegramIdPos: check('chk_users_telegram_id_pos', sql`${t.telegram_id} > 0`),
    chkFirstNameNonempty: check(
      'chk_users_first_name_nonempty',
      sql`length(trim(${t.first_name})) > 0`,
    ),
    chkLanguageCodeNonempty: check(
      'chk_users_language_code_nonempty',
      sql`length(trim(${t.language_code})) BETWEEN 2 AND 10`,
    ),
    chkTimezoneNonempty: check(
      'chk_users_timezone_nonempty',
      sql`length(trim(${t.timezone})) BETWEEN 1 AND 64`,
    ),
    chkReminderEnabledBool: check(
      'chk_users_reminder_enabled_bool',
      sql`${t.reminder_enabled} IN (0, 1)`,
    ),
    chkWeeklySummaryEnabledBool: check(
      'chk_users_weekly_summary_enabled_bool',
      sql`${t.weekly_summary_enabled} IN (0, 1)`,
    ),
    chkReminderTimeFmt: check(
      'chk_users_reminder_time_fmt',
      sql`length(${t.reminder_time_local}) = 5 AND ${t.reminder_time_local} GLOB '[0-2][0-9]:[0-5][0-9]' AND substr(${t.reminder_time_local}, 1, 2) <= '23'`,
    ),
    chkWeeklySummaryWeekday: check(
      'chk_users_weekly_summary_weekday',
      sql`${t.weekly_summary_weekday} BETWEEN 1 AND 7`,
    ),
    chkLastActiveFmt: check('chk_users_last_active_fmt', sqlNullableUtcIsoCheck(t.last_active_at)),
    chkCreatedAtFmt: check('chk_users_created_at_fmt', sqlUtcIsoCheck(t.created_at)),
    chkUpdatedAtFmt: check('chk_users_updated_at_fmt', sqlUtcIsoCheck(t.updated_at)),
  }),
).strict();

/**
 * 2. goals — Foydalanuvchi maqsadlari.
 * DIQQAT: `current_value_x100` faqat `check_ins` (Source of Truth) dan bitta atomar
 * correlated-subquery UPDATE orqali qayta hisoblanadigan cached qiymatdir.
 */
export const goals = table(
  'goals',
  {
    id: text('id').primaryKey(),
    user_id: text('user_id').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    goal_type: text('goal_type').notNull(),
    metric_mode: text('metric_mode').notNull(),
    metric_direction: text('metric_direction').notNull().default('increase'),
    status: text('status').notNull().default('active'),
    priority: text('priority').notNull().default('medium'),
    unit: text('unit').notNull(),
    start_value_x100: integer('start_value_x100').notNull().default(0),
    target_value_x100: integer('target_value_x100').notNull(),
    current_value_x100: integer('current_value_x100').notNull().default(0),
    version: integer('version').notNull().default(0),
    start_date: text('start_date').notNull(),
    deadline_date: text('deadline_date').notNull(),
    planning_mode: text('planning_mode').notNull().default('rule-based'),
    planning_config: json('planning_config').notNull().default({}),
    metadata: json('metadata').notNull().default({}),
    completed_at: text('completed_at'),
    deleted_at: text('deleted_at'),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (t) => ({
    idxUserActive: index('idx_goals_user_active')
      .on(t.user_id, t.status, t.deadline_date)
      .where(sql`deleted_at IS NULL`),
    idxUserCreated: index('idx_goals_user_created')
      .on(t.user_id, t.created_at)
      .where(sql`deleted_at IS NULL`),
    chkTitleNonempty: check('chk_goals_title_nonempty', sql`length(trim(${t.title})) > 0`),
    chkUnitNonempty: check('chk_goals_unit_nonempty', sql`length(trim(${t.unit})) > 0`),
    chkType: check(
      'chk_goals_type',
      sql`${t.goal_type} IN ('savings', 'reading', 'weight', 'language', 'running', 'business', 'custom')`,
    ),
    chkMetricMode: check(
      'chk_goals_metric_mode',
      sql`${t.metric_mode} IN ('cumulative', 'measurement', 'habit')`,
    ),
    chkMetricDirection: check(
      'chk_goals_metric_direction',
      sql`${t.metric_direction} IN ('increase', 'decrease', 'maintain')`,
    ),
    chkStatus: check(
      'chk_goals_status',
      sql`${t.status} IN ('active', 'paused', 'completed', 'archived')`,
    ),
    chkPriority: check('chk_goals_priority', sql`${t.priority} IN ('low', 'medium', 'high')`),
    chkPlanningMode: check(
      'chk_goals_planning_mode',
      sql`${t.planning_mode} IN ('rule-based', 'ai')`,
    ),
    chkScaledBounds: check(
      'chk_goals_scaled_bounds',
      sql`${t.start_value_x100} BETWEEN -99999999999999 AND 99999999999999 AND ${t.target_value_x100} BETWEEN -99999999999999 AND 99999999999999 AND ${t.current_value_x100} BETWEEN -99999999999999 AND 99999999999999`,
    ),
    chkStartDateFmt: check('chk_goals_start_date_fmt', sqlIsoDateCheck(t.start_date)),
    chkDeadlineDateFmt: check('chk_goals_deadline_date_fmt', sqlIsoDateCheck(t.deadline_date)),
    chkDates: check('chk_goals_dates', sql`${t.deadline_date} >= ${t.start_date}`),
    chkMaintainMeasurement: check(
      'chk_goals_maintain_measurement',
      sql`(${t.metric_direction} <> 'maintain') OR (${t.metric_mode} = 'measurement')`,
    ),
    chkDirectionValues: check(
      'chk_goals_direction_values',
      sql`((${t.metric_direction} <> 'increase') OR (${t.target_value_x100} > ${t.start_value_x100})) AND ((${t.metric_direction} <> 'decrease') OR (${t.target_value_x100} < ${t.start_value_x100}))`,
    ),
    chkHabitRules: check(
      'chk_goals_habit_rules',
      sql`(${t.metric_mode} <> 'habit') OR (${t.metric_direction} = 'increase' AND ${t.start_value_x100} = 0 AND ${t.target_value_x100} >= 100 AND (${t.target_value_x100} % 100) = 0)`,
    ),
    chkVersionNonneg: check('chk_goals_version_nonneg', sql`${t.version} >= 0`),
    chkSoftDeleteStatus: check(
      'chk_goals_soft_delete_status',
      sql`(${t.deleted_at} IS NULL) = (${t.status} <> 'archived')`,
    ),
    chkCompletedAtFmt: check('chk_goals_completed_at_fmt', sqlNullableUtcIsoCheck(t.completed_at)),
    chkDeletedAtFmt: check('chk_goals_deleted_at_fmt', sqlNullableUtcIsoCheck(t.deleted_at)),
    chkCreatedAtFmt: check('chk_goals_created_at_fmt', sqlUtcIsoCheck(t.created_at)),
    chkUpdatedAtFmt: check('chk_goals_updated_at_fmt', sqlUtcIsoCheck(t.updated_at)),
  }),
).strict();

/**
 * 3. milestones — Maqsadning oraliq bosqichlari (ownership service qatlamida tekshiriladi)
 */
export const milestones = table(
  'milestones',
  {
    id: text('id').primaryKey(),
    user_id: text('user_id').notNull(),
    goal_id: text('goal_id').notNull(),
    title: text('title').notNull(),
    sort_order: integer('sort_order').notNull().default(0),
    target_value_x100: integer('target_value_x100'),
    target_date: text('target_date'),
    status: text('status').notNull().default('pending'),
    completed_at: text('completed_at'),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (t) => ({
    idxUserGoalOrder: index('idx_milestones_user_goal_order').on(
      t.user_id,
      t.goal_id,
      t.sort_order,
    ),
    chkTitleNonempty: check('chk_milestones_title_nonempty', sql`length(trim(${t.title})) > 0`),
    chkStatus: check(
      'chk_milestones_status',
      sql`${t.status} IN ('pending', 'in_progress', 'completed', 'skipped')`,
    ),
    chkSortOrder: check('chk_milestones_sort_order', sql`${t.sort_order} >= 0`),
    chkTargetDateFmt: check(
      'chk_milestones_target_date_fmt',
      sqlNullableIsoDateCheck(t.target_date),
    ),
    chkCompletedAtFmt: check(
      'chk_milestones_completed_at_fmt',
      sqlNullableUtcIsoCheck(t.completed_at),
    ),
    chkCreatedAtFmt: check('chk_milestones_created_at_fmt', sqlUtcIsoCheck(t.created_at)),
    chkUpdatedAtFmt: check('chk_milestones_updated_at_fmt', sqlUtcIsoCheck(t.updated_at)),
  }),
).strict();

/**
 * 4. tasks — Kunlik, haftalik va bir martalik vazifalar.
 * `scheduled_weekdays` JSON massiv sifatida saqlanadi (masalan `[1, 3, 5]`).
 * DB CHECK massivning bo'sh emasligini, uzunligi 1..7 ekanini va `weekly_target_count` ga
 * mosligini tekshiradi; har bir elementning 1..7 butun son bo'lishi va takrorlanmasligi
 * hamda merged-row UPDATE qoidalari service/validation qatlamida majburiy bajariladi.
 */
export const tasks = table(
  'tasks',
  {
    id: text('id').primaryKey(),
    user_id: text('user_id').notNull(),
    goal_id: text('goal_id').notNull(),
    milestone_id: text('milestone_id'),
    title: text('title').notNull(),
    recurrence_type: text('recurrence_type').notNull(),
    scheduled_weekdays: json('scheduled_weekdays'),
    weekly_target_count: integer('weekly_target_count'),
    due_date: text('due_date'),
    target_amount_x100: integer('target_amount_x100'),
    unit: text('unit'),
    progress_mode: text('progress_mode').notNull(),
    status: text('status').notNull().default('active'),
    sort_order: integer('sort_order').notNull().default(0),
    deleted_at: text('deleted_at'),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (t) => ({
    idxUserToday: index('idx_tasks_user_today')
      .on(t.user_id, t.status, t.recurrence_type, t.due_date)
      .where(sql`deleted_at IS NULL`),
    idxUserGoal: index('idx_tasks_user_goal')
      .on(t.user_id, t.goal_id, t.sort_order)
      .where(sql`deleted_at IS NULL`),
    idxUserMilestone: index('idx_tasks_user_milestone')
      .on(t.user_id, t.milestone_id)
      .where(sql`milestone_id IS NOT NULL`),
    chkTitleNonempty: check('chk_tasks_title_nonempty', sql`length(trim(${t.title})) > 0`),
    chkRecurrenceType: check(
      'chk_tasks_recurrence_type',
      sql`${t.recurrence_type} IN ('once', 'daily', 'weekly')`,
    ),
    chkProgressMode: check(
      'chk_tasks_progress_mode',
      sql`${t.progress_mode} IN ('cumulative', 'measurement', 'habit')`,
    ),
    chkStatus: check(
      'chk_tasks_status',
      sql`${t.status} IN ('active', 'completed', 'paused', 'archived')`,
    ),
    chkWeeklyTargetCount: check(
      'chk_tasks_weekly_target_count',
      sql`${t.weekly_target_count} IS NULL OR (${t.weekly_target_count} BETWEEN 1 AND 7)`,
    ),
    chkScheduledWeekdaysJson: check(
      'chk_tasks_scheduled_weekdays_json',
      sql`${t.scheduled_weekdays} IS NULL OR (json_valid(${t.scheduled_weekdays}) = 1 AND json_type(${t.scheduled_weekdays}) = 'array' AND json_array_length(${t.scheduled_weekdays}) BETWEEN 1 AND 7 AND (${t.weekly_target_count} IS NULL OR json_array_length(${t.scheduled_weekdays}) = ${t.weekly_target_count}))`,
    ),
    chkRecurrenceSchedule: check(
      'chk_tasks_recurrence_schedule',
      sql`(${t.recurrence_type} = 'once' AND ${t.scheduled_weekdays} IS NULL AND ${t.weekly_target_count} IS NULL) OR (${t.recurrence_type} = 'daily' AND ${t.scheduled_weekdays} IS NULL AND ${t.weekly_target_count} IS NULL AND ${t.due_date} IS NULL) OR (${t.recurrence_type} = 'weekly' AND ${t.due_date} IS NULL AND (${t.scheduled_weekdays} IS NOT NULL OR ${t.weekly_target_count} IS NOT NULL))`,
    ),
    chkTargetAmount: check(
      'chk_tasks_target_amount',
      sql`${t.target_amount_x100} IS NULL OR (${t.target_amount_x100} > 0 AND ${t.target_amount_x100} <= 99999999999999)`,
    ),
    chkSortOrder: check('chk_tasks_sort_order', sql`${t.sort_order} >= 0`),
    chkSoftDeleteStatus: check(
      'chk_tasks_soft_delete_status',
      sql`(${t.deleted_at} IS NULL) = (${t.status} <> 'archived')`,
    ),
    chkDueDateFmt: check('chk_tasks_due_date_fmt', sqlNullableIsoDateCheck(t.due_date)),
    chkDeletedAtFmt: check('chk_tasks_deleted_at_fmt', sqlNullableUtcIsoCheck(t.deleted_at)),
    chkCreatedAtFmt: check('chk_tasks_created_at_fmt', sqlUtcIsoCheck(t.created_at)),
    chkUpdatedAtFmt: check('chk_tasks_updated_at_fmt', sqlUtcIsoCheck(t.updated_at)),
  }),
).strict();

/**
 * 5. check_ins — Progress tarixining yagona asosiy manbai (Source of Truth).
 * Bir kunda bitta vazifa uchun bir nechta check-in ruxsat etiladi; takroriy HTTP so'rovlar
 * majburiy `uq_checkins_user_idempotency (user_id, idempotency_key)` orqali bloklanadi.
 */
export const checkIns = table(
  'check_ins',
  {
    id: text('id').primaryKey(),
    user_id: text('user_id').notNull(),
    goal_id: text('goal_id').notNull(),
    task_id: text('task_id'),
    task_title_snapshot: text('task_title_snapshot'),
    entry_type: text('entry_type').notNull(),
    occurred_on: text('occurred_on').notNull(),
    status: text('status').notNull(),
    value_delta_x100: integer('value_delta_x100'),
    recorded_value_x100: integer('recorded_value_x100'),
    note: text('note'),
    idempotency_key: text('idempotency_key').notNull(),
    voided_at: text('voided_at'),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (t) => ({
    uqUserIdempotency: uniqueIndex('uq_checkins_user_idempotency').on(
      t.user_id,
      t.idempotency_key,
    ),
    idxUserGoalActive: index('idx_checkins_user_goal_active')
      .on(t.user_id, t.goal_id, t.entry_type, t.occurred_on, t.created_at)
      .where(sql`voided_at IS NULL`),
    idxUserDateActive: index('idx_checkins_user_date_active')
      .on(t.user_id, t.occurred_on)
      .where(sql`voided_at IS NULL`),
    idxTaskDateActive: index('idx_checkins_task_date_active')
      .on(t.user_id, t.task_id, t.occurred_on)
      .where(sql`task_id IS NOT NULL AND voided_at IS NULL`),
    chkEntryType: check(
      'chk_checkins_entry_type',
      sql`${t.entry_type} IN ('cumulative', 'measurement', 'habit')`,
    ),
    chkStatus: check('chk_checkins_status', sql`${t.status} IN ('done', 'partial', 'skipped')`),
    chkIdempotencyNonempty: check(
      'chk_checkins_idempotency_nonempty',
      sql`length(trim(${t.idempotency_key})) > 0`,
    ),
    chkNoMeasurementPartial: check(
      'chk_checkins_no_measurement_partial',
      sql`(${t.entry_type} <> 'measurement') OR (${t.status} <> 'partial')`,
    ),
    chkCumulativeValues: check(
      'chk_checkins_cumulative_values',
      sql`(${t.entry_type} <> 'cumulative') OR ((${t.status} IN ('done', 'partial') AND ${t.value_delta_x100} IS NOT NULL AND ${t.value_delta_x100} > 0 AND ${t.value_delta_x100} <= 99999999999999 AND ${t.recorded_value_x100} IS NULL) OR (${t.status} = 'skipped' AND ${t.value_delta_x100} IS NULL AND ${t.recorded_value_x100} IS NULL))`,
    ),
    chkMeasurementValues: check(
      'chk_checkins_measurement_values',
      sql`(${t.entry_type} <> 'measurement') OR ((${t.status} = 'done' AND ${t.recorded_value_x100} IS NOT NULL AND ${t.recorded_value_x100} BETWEEN -99999999999999 AND 99999999999999 AND ${t.value_delta_x100} IS NULL) OR (${t.status} = 'skipped' AND ${t.recorded_value_x100} IS NULL AND ${t.value_delta_x100} IS NULL))`,
    ),
    chkHabitValues: check(
      'chk_checkins_habit_values',
      sql`(${t.entry_type} <> 'habit') OR (${t.value_delta_x100} IS NULL AND ${t.recorded_value_x100} IS NULL)`,
    ),
    chkOccurredOnFmt: check('chk_checkins_occurred_on_fmt', sqlIsoDateCheck(t.occurred_on)),
    chkVoidedAtFmt: check('chk_checkins_voided_at_fmt', sqlNullableUtcIsoCheck(t.voided_at)),
    chkCreatedAtFmt: check('chk_checkins_created_at_fmt', sqlUtcIsoCheck(t.created_at)),
    chkUpdatedAtFmt: check('chk_checkins_updated_at_fmt', sqlUtcIsoCheck(t.updated_at)),
  }),
).strict();

/**
 * 6. reminder_deliveries — AT-MOST-ONCE eslatma yetkazish holatlari va deduplication.
 * State-machine invariantlari:
 * - pending: attempt_count < max_attempts; locked_by/lease_expires_at/sent_at NULL
 * - processing: attempt_count >= 1; locked_by & lease_expires_at NOT NULL; next_retry_at/sent_at NULL
 * - sent: sent_at NOT NULL; locked_by/lease_expires_at/next_retry_at NULL
 * - failed: error_code NOT NULL; locked_by/lease_expires_at/next_retry_at/sent_at NULL
 * - skipped: locked_by/lease_expires_at/next_retry_at/sent_at NULL
 */
export const reminderDeliveries = table(
  'reminder_deliveries',
  {
    id: text('id').primaryKey(),
    user_id: text('user_id').notNull(),
    goal_id: text('goal_id'),
    reminder_type: text('reminder_type').notNull(),
    scheduled_for_date: text('scheduled_for_date').notNull(),
    slot_key: text('slot_key').notNull(),
    dedupe_key: text('dedupe_key').notNull(),
    status: text('status').notNull().default('pending'),
    locked_by: text('locked_by'),
    lease_expires_at: text('lease_expires_at'),
    attempt_count: integer('attempt_count').notNull().default(0),
    max_attempts: integer('max_attempts').notNull().default(3),
    next_retry_at: text('next_retry_at'),
    telegram_message_id: integer('telegram_message_id'),
    error_code: text('error_code'),
    error_message: text('error_message'),
    sent_at: text('sent_at'),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (t) => ({
    uqDedupeKey: uniqueIndex('uq_reminder_dedupe_key').on(t.dedupe_key),
    idxClaim: index('idx_reminder_claim')
      .on(t.status, t.next_retry_at, t.created_at)
      .where(sql`status = 'pending'`),
    idxLease: index('idx_reminder_lease')
      .on(t.lease_expires_at)
      .where(sql`status = 'processing'`),
    idxUserDate: index('idx_reminder_user_date').on(t.user_id, t.scheduled_for_date),
    idxUserGoal: index('idx_reminder_user_goal')
      .on(t.user_id, t.goal_id)
      .where(sql`goal_id IS NOT NULL`),
    chkType: check(
      'chk_reminder_type',
      sql`${t.reminder_type} IN ('daily_digest', 'weekly_summary', 'deadline_warning', 'streak_risk')`,
    ),
    chkStatus: check(
      'chk_reminder_status',
      sql`${t.status} IN ('pending', 'processing', 'sent', 'failed', 'skipped')`,
    ),
    chkSlotKeyNonempty: check(
      'chk_reminder_slot_key_nonempty',
      sql`length(trim(${t.slot_key})) > 0`,
    ),
    chkDedupeNonempty: check(
      'chk_reminder_dedupe_nonempty',
      sql`length(trim(${t.dedupe_key})) > 0`,
    ),
    chkAttempts: check(
      'chk_reminder_attempts',
      sql`${t.attempt_count} >= 0 AND ${t.max_attempts} >= 1 AND ${t.attempt_count} <= ${t.max_attempts}`,
    ),
    chkPendingState: check(
      'chk_reminder_pending_state',
      sql`(${t.status} <> 'pending') OR (${t.attempt_count} < ${t.max_attempts} AND ${t.locked_by} IS NULL AND ${t.lease_expires_at} IS NULL AND ${t.sent_at} IS NULL)`,
    ),
    chkProcessingState: check(
      'chk_reminder_processing_state',
      sql`(${t.status} <> 'processing') OR (${t.attempt_count} >= 1 AND ${t.locked_by} IS NOT NULL AND length(trim(${t.locked_by})) > 0 AND ${t.lease_expires_at} IS NOT NULL AND ${t.next_retry_at} IS NULL AND ${t.sent_at} IS NULL)`,
    ),
    chkSentState: check(
      'chk_reminder_sent_state',
      sql`(${t.status} <> 'sent') OR (${t.sent_at} IS NOT NULL AND ${t.locked_by} IS NULL AND ${t.lease_expires_at} IS NULL AND ${t.next_retry_at} IS NULL)`,
    ),
    chkFailedState: check(
      'chk_reminder_failed_state',
      sql`(${t.status} <> 'failed') OR (${t.error_code} IS NOT NULL AND length(trim(${t.error_code})) > 0 AND ${t.locked_by} IS NULL AND ${t.lease_expires_at} IS NULL AND ${t.next_retry_at} IS NULL AND ${t.sent_at} IS NULL)`,
    ),
    chkSkippedState: check(
      'chk_reminder_skipped_state',
      sql`(${t.status} <> 'skipped') OR (${t.locked_by} IS NULL AND ${t.lease_expires_at} IS NULL AND ${t.next_retry_at} IS NULL AND ${t.sent_at} IS NULL)`,
    ),
    chkTelegramMsgId: check(
      'chk_reminder_telegram_msg_id',
      sql`(${t.telegram_message_id} IS NULL) OR (${t.status} = 'sent' AND ${t.telegram_message_id} > 0)`,
    ),
    chkScheduledDateFmt: check(
      'chk_reminder_scheduled_date_fmt',
      sqlIsoDateCheck(t.scheduled_for_date),
    ),
    chkLeaseExpiresFmt: check(
      'chk_reminder_lease_expires_fmt',
      sqlNullableUtcIsoCheck(t.lease_expires_at),
    ),
    chkNextRetryFmt: check(
      'chk_reminder_next_retry_fmt',
      sqlNullableUtcIsoCheck(t.next_retry_at),
    ),
    chkSentAtFmt: check('chk_reminder_sent_at_fmt', sqlNullableUtcIsoCheck(t.sent_at)),
    chkCreatedAtFmt: check('chk_reminder_created_at_fmt', sqlUtcIsoCheck(t.created_at)),
    chkUpdatedAtFmt: check('chk_reminder_updated_at_fmt', sqlUtcIsoCheck(t.updated_at)),
  }),
).strict();
