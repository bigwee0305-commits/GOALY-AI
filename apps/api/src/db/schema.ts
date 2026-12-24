import type { PlanningConfig } from '@goaly/shared';
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

/**
 * 1. users — Telegram foydalanuvchilari (minimal PII, IANA timezone va eslatma sozlamalari)
 */
export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    telegram_id: bigint('telegram_id', { mode: 'number' }).notNull(),
    first_name: varchar('first_name', { length: 128 }).notNull(),
    username: varchar('username', { length: 64 }),
    language_code: varchar('language_code', { length: 10 }).notNull().default('uz'),
    timezone: varchar('timezone', { length: 64 }).notNull().default('Asia/Tashkent'),
    reminder_enabled: boolean('reminder_enabled').notNull().default(true),
    reminder_time_local: varchar('reminder_time_local', { length: 5 }).notNull().default('09:00'),
    last_active_at: timestamp('last_active_at', { withTimezone: true }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('uq_users_telegram_id').on(table.telegram_id),
    index('idx_users_reminders')
      .on(table.reminder_enabled, table.reminder_time_local, table.timezone)
      .where(sql`${table.reminder_enabled} = true`),
    check('chk_users_telegram_id_pos', sql`${table.telegram_id} > 0`),
    check('chk_users_first_name_nonempty', sql`length(btrim(${table.first_name})) > 0`),
    check(
      'chk_users_reminder_time_fmt',
      sql`${table.reminder_time_local} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`,
    ),
  ],
);

/**
 * 2. goals — Foydalanuvchi maqsadlari (current_value check_ins dan qayta hisoblanadigan cache)
 */
export const goals = pgTable(
  'goals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 120 }).notNull(),
    description: text('description'),
    goal_type: varchar('goal_type', { length: 24 }).notNull(),
    metric_mode: varchar('metric_mode', { length: 16 }).notNull(),
    metric_direction: varchar('metric_direction', { length: 16 }).notNull().default('increase'),
    status: varchar('status', { length: 16 }).notNull().default('active'),
    priority: varchar('priority', { length: 16 }).notNull().default('medium'),
    unit: varchar('unit', { length: 32 }).notNull(),
    start_value: numeric('start_value', { precision: 14, scale: 2 }).notNull().default('0'),
    target_value: numeric('target_value', { precision: 14, scale: 2 }).notNull(),
    current_value: numeric('current_value', { precision: 14, scale: 2 }).notNull().default('0'),
    start_date: date('start_date', { mode: 'string' }).notNull(),
    deadline_date: date('deadline_date', { mode: 'string' }).notNull(),
    planning_mode: varchar('planning_mode', { length: 16 }).notNull().default('rule-based'),
    planning_config: jsonb('planning_config')
      .$type<PlanningConfig>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    metadata: jsonb('metadata')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    completed_at: timestamp('completed_at', { withTimezone: true }),
    deleted_at: timestamp('deleted_at', { withTimezone: true }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('uq_goals_id_user').on(table.id, table.user_id),
    index('idx_goals_user_active')
      .on(table.user_id, table.status, table.deadline_date)
      .where(sql`${table.deleted_at} IS NULL`),
    index('idx_goals_user_created')
      .on(table.user_id, table.created_at)
      .where(sql`${table.deleted_at} IS NULL`),
    check('chk_goals_title_nonempty', sql`length(btrim(${table.title})) > 0`),
    check('chk_goals_unit_nonempty', sql`length(btrim(${table.unit})) > 0`),
    check(
      'chk_goals_type',
      sql`${table.goal_type} IN ('savings', 'reading', 'weight', 'language', 'running', 'business', 'custom')`,
    ),
    check(
      'chk_goals_metric_mode',
      sql`${table.metric_mode} IN ('cumulative', 'measurement', 'habit')`,
    ),
    check(
      'chk_goals_metric_direction',
      sql`${table.metric_direction} IN ('increase', 'decrease', 'maintain')`,
    ),
    check(
      'chk_goals_status',
      sql`${table.status} IN ('active', 'paused', 'completed', 'archived')`,
    ),
    check('chk_goals_priority', sql`${table.priority} IN ('low', 'medium', 'high')`),
    check('chk_goals_planning_mode', sql`${table.planning_mode} IN ('rule-based', 'ai')`),
    check('chk_goals_dates', sql`${table.deadline_date} >= ${table.start_date}`),
    check(
      'chk_goals_maintain_measurement',
      sql`(${table.metric_direction} <> 'maintain') OR (${table.metric_mode} = 'measurement')`,
    ),
    check(
      'chk_goals_direction_values',
      sql`((${table.metric_direction} <> 'increase') OR (${table.target_value} > ${table.start_value})) AND ((${table.metric_direction} <> 'decrease') OR (${table.target_value} < ${table.start_value}))`,
    ),
    check(
      'chk_goals_habit_rules',
      sql`(${table.metric_mode} <> 'habit') OR (${table.metric_direction} = 'increase' AND ${table.start_value} = 0 AND ${table.target_value} >= 1 AND ${table.target_value} = trunc(${table.target_value}))`,
    ),
    check(
      'chk_goals_soft_delete_status',
      sql`(${table.deleted_at} IS NULL) = (${table.status} <> 'archived')`,
    ),
  ],
);

/**
 * 3. milestones — Maqsadning oraliq bosqichlari
 */
export const milestones = pgTable(
  'milestones',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    user_id: uuid('user_id').notNull(),
    goal_id: uuid('goal_id').notNull(),
    title: varchar('title', { length: 140 }).notNull(),
    sort_order: smallint('sort_order').notNull().default(0),
    target_value: numeric('target_value', { precision: 14, scale: 2 }),
    target_date: date('target_date', { mode: 'string' }),
    status: varchar('status', { length: 16 }).notNull().default('pending'),
    completed_at: timestamp('completed_at', { withTimezone: true }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('uq_milestones_id_user_goal').on(table.id, table.user_id, table.goal_id),
    foreignKey({
      name: 'fk_milestones_goal_user',
      columns: [table.goal_id, table.user_id],
      foreignColumns: [goals.id, goals.user_id],
    }).onDelete('cascade'),
    index('idx_milestones_user_goal_order').on(table.user_id, table.goal_id, table.sort_order),
    check('chk_milestones_title_nonempty', sql`length(btrim(${table.title})) > 0`),
    check(
      'chk_milestones_status',
      sql`${table.status} IN ('pending', 'in_progress', 'completed', 'skipped')`,
    ),
    check('chk_milestones_sort_order', sql`${table.sort_order} >= 0`),
  ],
);

/**
 * 4. tasks — Kunlik, haftalik va bir martalik vazifalar.
 * Eslatma: PG15 column-list FK
 *   fk_tasks_milestone_scope (milestone_id, user_id, goal_id)
 *     -> milestones(id, user_id, goal_id) ON DELETE SET NULL (milestone_id)
 * custom SQL migratsiyada qo'shiladi (Drizzle DSL column-list SET NULL ni qo'llamagani uchun).
 */
export const tasks = pgTable(
  'tasks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    user_id: uuid('user_id').notNull(),
    goal_id: uuid('goal_id').notNull(),
    milestone_id: uuid('milestone_id'),
    title: varchar('title', { length: 160 }).notNull(),
    recurrence_type: varchar('recurrence_type', { length: 16 }).notNull(),
    scheduled_weekdays: smallint('scheduled_weekdays').array(),
    weekly_target_count: smallint('weekly_target_count'),
    due_date: date('due_date', { mode: 'string' }),
    target_amount: numeric('target_amount', { precision: 14, scale: 2 }),
    unit: varchar('unit', { length: 32 }),
    progress_mode: varchar('progress_mode', { length: 16 }).notNull(),
    status: varchar('status', { length: 16 }).notNull().default('active'),
    sort_order: smallint('sort_order').notNull().default(0),
    deleted_at: timestamp('deleted_at', { withTimezone: true }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('uq_tasks_id_user_goal').on(table.id, table.user_id, table.goal_id),
    foreignKey({
      name: 'fk_tasks_goal_user',
      columns: [table.goal_id, table.user_id],
      foreignColumns: [goals.id, goals.user_id],
    }).onDelete('cascade'),
    index('idx_tasks_user_today')
      .on(table.user_id, table.status, table.recurrence_type, table.due_date)
      .where(sql`${table.deleted_at} IS NULL`),
    index('idx_tasks_user_goal')
      .on(table.user_id, table.goal_id, table.sort_order)
      .where(sql`${table.deleted_at} IS NULL`),
    check('chk_tasks_title_nonempty', sql`length(btrim(${table.title})) > 0`),
    check('chk_tasks_recurrence_type', sql`${table.recurrence_type} IN ('once', 'daily', 'weekly')`),
    check(
      'chk_tasks_progress_mode',
      sql`${table.progress_mode} IN ('cumulative', 'measurement', 'habit')`,
    ),
    check(
      'chk_tasks_status',
      sql`${table.status} IN ('active', 'completed', 'paused', 'archived')`,
    ),
    check(
      'chk_tasks_weekly_target_count',
      sql`${table.weekly_target_count} IS NULL OR (${table.weekly_target_count} BETWEEN 1 AND 7)`,
    ),
    check(
      'chk_tasks_scheduled_weekdays',
      sql`${table.scheduled_weekdays} IS NULL OR (cardinality(${table.scheduled_weekdays}) BETWEEN 1 AND 7 AND ${table.scheduled_weekdays} <@ ARRAY[1,2,3,4,5,6,7]::smallint[])`,
    ),
    check(
      'chk_tasks_recurrence_schedule',
      sql`(${table.recurrence_type} = 'once' AND ${table.scheduled_weekdays} IS NULL AND ${table.weekly_target_count} IS NULL) OR (${table.recurrence_type} = 'daily' AND ${table.scheduled_weekdays} IS NULL AND ${table.weekly_target_count} IS NULL AND ${table.due_date} IS NULL) OR (${table.recurrence_type} = 'weekly' AND ${table.due_date} IS NULL AND (${table.scheduled_weekdays} IS NOT NULL OR ${table.weekly_target_count} IS NOT NULL) AND (${table.scheduled_weekdays} IS NULL OR ${table.weekly_target_count} IS NULL OR cardinality(${table.scheduled_weekdays}) = ${table.weekly_target_count}))`,
    ),
    check(
      'chk_tasks_target_amount',
      sql`${table.target_amount} IS NULL OR ${table.target_amount} > 0`,
    ),
    check('chk_tasks_sort_order', sql`${table.sort_order} >= 0`),
    check(
      'chk_tasks_soft_delete_status',
      sql`(${table.deleted_at} IS NULL) = (${table.status} <> 'archived')`,
    ),
  ],
);

/**
 * 5. check_ins — Progress tarixining asosiy manbai (Source of Truth).
 * Bir vazifaga bir kunda bir nechta check-in ruxsat etiladi; dublikat HTTP so'rovlar
 * majburiy (user_id, idempotency_key) UNIQUE orqali bloklanadi.
 * Eslatma: PG15 column-list FK
 *   fk_checkins_task_scope (task_id, user_id, goal_id)
 *     -> tasks(id, user_id, goal_id) ON DELETE SET NULL (task_id)
 * custom SQL migratsiyada qo'shiladi.
 */
export const checkIns = pgTable(
  'check_ins',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    user_id: uuid('user_id').notNull(),
    goal_id: uuid('goal_id').notNull(),
    task_id: uuid('task_id'),
    task_title_snapshot: varchar('task_title_snapshot', { length: 160 }),
    entry_type: varchar('entry_type', { length: 16 }).notNull(),
    occurred_on: date('occurred_on', { mode: 'string' }).notNull(),
    status: varchar('status', { length: 16 }).notNull(),
    value_delta: numeric('value_delta', { precision: 14, scale: 2 }),
    recorded_value: numeric('recorded_value', { precision: 14, scale: 2 }),
    note: varchar('note', { length: 300 }),
    idempotency_key: varchar('idempotency_key', { length: 64 }).notNull(),
    voided_at: timestamp('voided_at', { withTimezone: true }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('uq_checkins_user_idempotency').on(table.user_id, table.idempotency_key),
    foreignKey({
      name: 'fk_checkins_goal_user',
      columns: [table.goal_id, table.user_id],
      foreignColumns: [goals.id, goals.user_id],
    }).onDelete('cascade'),
    index('idx_checkins_user_goal_active')
      .on(table.user_id, table.goal_id, table.entry_type, table.occurred_on, table.created_at)
      .where(sql`${table.voided_at} IS NULL`),
    index('idx_checkins_user_date_active')
      .on(table.user_id, table.occurred_on)
      .where(sql`${table.voided_at} IS NULL`),
    index('idx_checkins_task_date_active')
      .on(table.user_id, table.task_id, table.occurred_on)
      .where(sql`${table.task_id} IS NOT NULL AND ${table.voided_at} IS NULL`),
    check(
      'chk_checkins_entry_type',
      sql`${table.entry_type} IN ('cumulative', 'measurement', 'habit')`,
    ),
    check('chk_checkins_status', sql`${table.status} IN ('done', 'partial', 'skipped')`),
    check('chk_checkins_idempotency_nonempty', sql`length(btrim(${table.idempotency_key})) > 0`),
    check(
      'chk_checkins_no_measurement_partial',
      sql`(${table.entry_type} <> 'measurement') OR (${table.status} <> 'partial')`,
    ),
    check(
      'chk_checkins_cumulative_values',
      sql`(${table.entry_type} <> 'cumulative') OR ((${table.status} IN ('done', 'partial') AND ${table.value_delta} > 0 AND ${table.recorded_value} IS NULL) OR (${table.status} = 'skipped' AND ${table.value_delta} IS NULL AND ${table.recorded_value} IS NULL))`,
    ),
    check(
      'chk_checkins_measurement_values',
      sql`(${table.entry_type} <> 'measurement') OR ((${table.status} = 'done' AND ${table.recorded_value} IS NOT NULL AND ${table.value_delta} IS NULL) OR (${table.status} = 'skipped' AND ${table.recorded_value} IS NULL AND ${table.value_delta} IS NULL))`,
    ),
    check(
      'chk_checkins_habit_values',
      sql`(${table.entry_type} <> 'habit') OR (${table.value_delta} IS NULL AND ${table.recorded_value} IS NULL)`,
    ),
  ],
);

/**
 * 6. reminder_deliveries — AT-MOST-ONCE eslatma yetkazish holatlari va deduplication.
 * Eslatma: PG15 column-list FK
 *   fk_reminder_deliveries_goal_scope (goal_id, user_id)
 *     -> goals(id, user_id) ON DELETE SET NULL (goal_id)
 * custom SQL migratsiyada qo'shiladi.
 */
export const reminderDeliveries = pgTable(
  'reminder_deliveries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    goal_id: uuid('goal_id'),
    reminder_type: varchar('reminder_type', { length: 32 }).notNull(),
    scheduled_for_date: date('scheduled_for_date', { mode: 'string' }).notNull(),
    slot_key: varchar('slot_key', { length: 48 }).notNull(),
    dedupe_key: varchar('dedupe_key', { length: 180 }).notNull(),
    status: varchar('status', { length: 16 }).notNull().default('pending'),
    locked_by: uuid('locked_by'),
    lease_expires_at: timestamp('lease_expires_at', { withTimezone: true }),
    attempt_count: smallint('attempt_count').notNull().default(0),
    max_attempts: smallint('max_attempts').notNull().default(3),
    next_retry_at: timestamp('next_retry_at', { withTimezone: true }),
    telegram_message_id: bigint('telegram_message_id', { mode: 'number' }),
    error_code: varchar('error_code', { length: 64 }),
    error_message: varchar('error_message', { length: 255 }),
    sent_at: timestamp('sent_at', { withTimezone: true }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('uq_reminder_dedupe_key').on(table.dedupe_key),
    index('idx_reminder_claim')
      .on(table.status, table.next_retry_at, table.created_at)
      .where(sql`${table.status} = 'pending'`),
    index('idx_reminder_lease')
      .on(table.lease_expires_at)
      .where(sql`${table.status} = 'processing'`),
    index('idx_reminder_user_date').on(table.user_id, table.scheduled_for_date),
    check(
      'chk_reminder_type',
      sql`${table.reminder_type} IN ('daily_digest', 'deadline_warning', 'streak_risk')`,
    ),
    check(
      'chk_reminder_status',
      sql`${table.status} IN ('pending', 'processing', 'sent', 'failed', 'skipped')`,
    ),
    check('chk_reminder_dedupe_nonempty', sql`length(btrim(${table.dedupe_key})) > 0`),
    check(
      'chk_reminder_attempts',
      sql`${table.attempt_count} >= 0 AND ${table.max_attempts} >= 1 AND ${table.attempt_count} <= ${table.max_attempts}`,
    ),
    check(
      'chk_reminder_processing_lock',
      sql`(${table.status} <> 'processing') OR (${table.locked_by} IS NOT NULL AND ${table.lease_expires_at} IS NOT NULL)`,
    ),
    check(
      'chk_reminder_sent_at',
      sql`(${table.status} <> 'sent') OR (${table.sent_at} IS NOT NULL)`,
    ),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
export type GoalRow = typeof goals.$inferSelect;
export type NewGoalRow = typeof goals.$inferInsert;
export type MilestoneRow = typeof milestones.$inferSelect;
export type NewMilestoneRow = typeof milestones.$inferInsert;
export type TaskRow = typeof tasks.$inferSelect;
export type NewTaskRow = typeof tasks.$inferInsert;
export type CheckInRow = typeof checkIns.$inferSelect;
export type NewCheckInRow = typeof checkIns.$inferInsert;
export type ReminderDeliveryRow = typeof reminderDeliveries.$inferSelect;
export type NewReminderDeliveryRow = typeof reminderDeliveries.$inferInsert;
