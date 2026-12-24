import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadProjectConfig } from '../../node_modules/@tgcloud/cli/src/core/project-config.js';
import * as schemaModule from '../../tgcloud/schema.js';
import {
  compileTableToSqliteDdl,
  foreignKey,
  integer,
  type CheckDescriptor,
  type IndexDescriptor,
  type TableDescriptor,
} from './helpers/tgcloud-sdk-harness.js';

const CURRENT_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(CURRENT_DIR, '../..');
const TGCLOUD_DIR = resolve(ROOT_DIR, 'tgcloud');

function collectJsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectJsFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

function createInMemorySqliteDb(tables: TableDescriptor[]): DatabaseSync {
  const sqlite = new DatabaseSync(':memory:');
  for (const tbl of tables) {
    for (const stmt of compileTableToSqliteDdl(tbl)) {
      sqlite.exec(stmt);
    }
  }
  return sqlite;
}

describe('Telegram Serverless project config & runtime constraints', () => {
  it('validates tgcloud.jsonc via @tgcloud/cli official parser (offline)', () => {
    const prevCwd = process.cwd();
    try {
      process.chdir(ROOT_DIR);
      const config = loadProjectConfig();
      expect(config.static).toEqual({
        source: 'apps/web/dist',
        config: {
          spa: true,
          immutable: ['/assets/*'],
          headers: [{ path: '/*', set: { 'Referrer-Policy': 'no-referrer' } }],
        },
      });
      // Only the real reminder dispatcher schedule (5-field UTC cron) is declared
      expect(config.schedules).toEqual({
        'reminder-dispatch': { task: 'reminderDispatcher', cron: '*/5 * * * *' },
      });
    } finally {
      process.chdir(prevCwd);
    }
  });

  it('enforces tgcloud runtime import rules across all files under tgcloud/', () => {
    const files = collectJsFiles(TGCLOUD_DIR);
    expect(files.length).toBeGreaterThanOrEqual(4);

    const importRegex = /from\s+['"]([^'"]+)['"]/g;
    const allowedBareImports = new Set([
      'sdk',
      'sdk/db',
      'sdk/api',
      'sdk/fetch',
      'sdk/cache',
      'sdk/kv',
      'sdk/tasks',
    ]);

    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      const code = content
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:])\/\/.*$/gm, '$1');

      // No forbidden Node/npm/PostgreSQL runtime constructs in executable code
      expect(code).not.toMatch(/\bfrom\s+['"]zod['"]/);
      expect(code).not.toMatch(/\bsetTimeout\s*\(/);
      expect(code).not.toMatch(/\bsetInterval\s*\(/);
      expect(code).not.toMatch(/\bdb\.transaction\s*\(/);
      expect(code).not.toMatch(/\.references\s*\(/);
      expect(code).not.toMatch(/\bforeignKey\s*\(/);

      for (const match of code.matchAll(importRegex)) {
        const specifier = match[1]!;
        if (specifier.startsWith('.')) {
          expect(specifier.endsWith('.js')).toBe(true);
          const resolvedTarget = resolve(dirname(file), specifier);
          expect(resolvedTarget.startsWith(TGCLOUD_DIR)).toBe(true);
        } else {
          expect(allowedBareImports.has(specifier)).toBe(true);
        }
      }
    }
  });

  it('rejects foreign key declarations in harness matching real tgcloud runtime', () => {
    expect(() => integer('user_id').references()).toThrow(/Foreign keys are not supported/);
    expect(() => foreignKey()).toThrow(/Foreign keys are not supported/);
  });
});

describe('tgcloud/schema.js — 6 SQLite tables structure & hardened constraints', () => {
  const tables = [
    schemaModule.users,
    schemaModule.goals,
    schemaModule.milestones,
    schemaModule.tasks,
    schemaModule.checkIns,
    schemaModule.reminderDeliveries,
  ] as unknown as TableDescriptor[];

  it('defines all 6 expected STRICT tables with primary keys and ownership columns', () => {
    expect(tables.map((t) => t.__tableName)).toEqual([
      'users',
      'goals',
      'milestones',
      'tasks',
      'check_ins',
      'reminder_deliveries',
    ]);

    for (const tbl of tables) {
      expect(tbl.__strict).toBe(true);
      expect(tbl.__columns.id?.isPrimaryKey).toBe(true);
      expect(tbl.__columns.created_at?.isNotNull).toBe(true);
      expect(tbl.__columns.updated_at?.isNotNull).toBe(true);
    }

    for (const tbl of tables.slice(1)) {
      expect(tbl.__columns.user_id?.isNotNull).toBe(true);
    }
  });

  it('defines scaled x100 integer columns, JSON columns, and weekly summary index', () => {
    const usersExtras = Object.values((schemaModule.users as unknown as TableDescriptor).__extras);
    const findIdx = (extras: Array<IndexDescriptor | CheckDescriptor>, name: string) =>
      extras.find((e): e is IndexDescriptor => e.kind !== 'check' && e.name === name);

    expect(findIdx(usersExtras, 'idx_users_reminders')).toMatchObject({
      kind: 'index',
      columns: ['reminder_time_local', 'timezone'],
      whereClause: 'reminder_enabled = 1',
    });
    expect(findIdx(usersExtras, 'idx_users_weekly_summary')).toMatchObject({
      kind: 'index',
      columns: ['weekly_summary_weekday', 'reminder_time_local', 'timezone'],
      whereClause: 'weekly_summary_enabled = 1',
    });

    const goalsTbl = schemaModule.goals as unknown as TableDescriptor;
    expect(goalsTbl.__columns.start_value_x100?.sqliteType).toBe('INTEGER');
    expect(goalsTbl.__columns.target_value_x100?.sqliteType).toBe('INTEGER');
    expect(goalsTbl.__columns.current_value_x100?.sqliteType).toBe('INTEGER');
    expect(goalsTbl.__columns.version?.sqliteType).toBe('INTEGER');
    expect(goalsTbl.__columns.planning_config?.mode).toBe('json');
    expect(goalsTbl.__columns.metadata?.mode).toBe('json');

    const tasksTbl = schemaModule.tasks as unknown as TableDescriptor;
    expect(tasksTbl.__columns.scheduled_weekdays?.mode).toBe('json');
    expect(tasksTbl.__columns.target_amount_x100?.sqliteType).toBe('INTEGER');

    const checkInsTbl = schemaModule.checkIns as unknown as TableDescriptor;
    expect(checkInsTbl.__columns.value_delta_x100?.sqliteType).toBe('INTEGER');
    expect(checkInsTbl.__columns.recorded_value_x100?.sqliteType).toBe('INTEGER');
    expect(checkInsTbl.__columns.idempotency_key?.isNotNull).toBe(true);
  });

  it('defines required unique indexes and omits daily per-task check-in uniqueness', () => {
    const usersExtras = Object.values((schemaModule.users as unknown as TableDescriptor).__extras);
    const checkInExtras = Object.values((schemaModule.checkIns as unknown as TableDescriptor).__extras);
    const reminderExtras = Object.values(
      (schemaModule.reminderDeliveries as unknown as TableDescriptor).__extras,
    );

    const findIdx = (extras: Array<IndexDescriptor | CheckDescriptor>, name: string) =>
      extras.find((e): e is IndexDescriptor => e.kind !== 'check' && e.name === name);

    expect(findIdx(usersExtras, 'uq_users_telegram_id')).toMatchObject({
      kind: 'uniqueIndex',
      columns: ['telegram_id'],
    });

    expect(findIdx(checkInExtras, 'uq_checkins_user_idempotency')).toMatchObject({
      kind: 'uniqueIndex',
      columns: ['user_id', 'idempotency_key'],
    });

    const checkInUniqueCols = checkInExtras
      .filter((e): e is IndexDescriptor => e.kind === 'uniqueIndex' || e.kind === 'unique')
      .map((e) => e.columns.join(','));
    expect(checkInUniqueCols).toEqual(['user_id,idempotency_key']);

    expect(findIdx(reminderExtras, 'uq_reminder_dedupe_key')).toMatchObject({
      kind: 'uniqueIndex',
      columns: ['dedupe_key'],
    });
  });

  it('enforces CRIT-1 cumulative CHECK NULL bypass protection and check-in value invariants (SQLite 3)', () => {
    const sqlite = createInMemorySqliteDb(tables);
    try {
      const now = '2026-12-24T12:00:00.000Z';
      const userId = '550e8400-e29b-41d4-a716-446655440000';
      const goalId = '550e8400-e29b-41d4-a716-446655440001';
      const taskId = '550e8400-e29b-41d4-a716-446655440002';

      const insertCheckIn = sqlite.prepare(
        `INSERT INTO check_ins (
           id, user_id, goal_id, task_id, entry_type, occurred_on, status,
           value_delta_x100, recorded_value_x100, idempotency_key, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );

      // Valid cumulative done, partial (multiple same day), and skipped
      insertCheckIn.run(
        '550e8400-e29b-41d4-a716-446655440010',
        userId,
        goalId,
        taskId,
        'cumulative',
        '2026-12-24',
        'done',
        1000,
        null,
        '7c9e6679-7425-40de-944b-e07fc1f90ae1',
        now,
        now,
      );
      insertCheckIn.run(
        '550e8400-e29b-41d4-a716-446655440011',
        userId,
        goalId,
        taskId,
        'cumulative',
        '2026-12-24',
        'partial',
        550,
        null,
        '7c9e6679-7425-40de-944b-e07fc1f90ae2',
        now,
        now,
      );
      insertCheckIn.run(
        '550e8400-e29b-41d4-a716-446655440012',
        userId,
        goalId,
        taskId,
        'cumulative',
        '2026-12-24',
        'skipped',
        null,
        null,
        '7c9e6679-7425-40de-944b-e07fc1f90ae3',
        now,
        now,
      );

      // CRIT-1 regression: cumulative + done + value_delta_x100 NULL must be rejected
      expect(() =>
        insertCheckIn.run(
          '550e8400-e29b-41d4-a716-446655440013',
          userId,
          goalId,
          taskId,
          'cumulative',
          '2026-12-24',
          'done',
          null,
          null,
          '7c9e6679-7425-40de-944b-e07fc1f90ae4',
          now,
          now,
        ),
      ).toThrow();

      // CRIT-1 regression: cumulative + partial + value_delta_x100 NULL must be rejected
      expect(() =>
        insertCheckIn.run(
          '550e8400-e29b-41d4-a716-446655440014',
          userId,
          goalId,
          taskId,
          'cumulative',
          '2026-12-24',
          'partial',
          null,
          null,
          '7c9e6679-7425-40de-944b-e07fc1f90ae5',
          now,
          now,
        ),
      ).toThrow();

      // cumulative + done + value_delta_x100 = 0 must be rejected
      expect(() =>
        insertCheckIn.run(
          '550e8400-e29b-41d4-a716-446655440015',
          userId,
          goalId,
          taskId,
          'cumulative',
          '2026-12-24',
          'done',
          0,
          null,
          '7c9e6679-7425-40de-944b-e07fc1f90ae6',
          now,
          now,
        ),
      ).toThrow();

      // cumulative + done + recorded_value_x100 non-null must be rejected
      expect(() =>
        insertCheckIn.run(
          '550e8400-e29b-41d4-a716-446655440016',
          userId,
          goalId,
          taskId,
          'cumulative',
          '2026-12-24',
          'done',
          500,
          8000,
          '7c9e6679-7425-40de-944b-e07fc1f90ae7',
          now,
          now,
        ),
      ).toThrow();

      // Duplicate (user_id, idempotency_key) rejected
      expect(() =>
        insertCheckIn.run(
          '550e8400-e29b-41d4-a716-446655440017',
          userId,
          goalId,
          taskId,
          'cumulative',
          '2026-12-24',
          'done',
          1000,
          null,
          '7c9e6679-7425-40de-944b-e07fc1f90ae1',
          now,
          now,
        ),
      ).toThrow();

      // measurement + partial rejected
      expect(() =>
        insertCheckIn.run(
          '550e8400-e29b-41d4-a716-446655440018',
          userId,
          goalId,
          null,
          'measurement',
          '2026-12-24',
          'partial',
          null,
          8250,
          '7c9e6679-7425-40de-944b-e07fc1f90ae8',
          now,
          now,
        ),
      ).toThrow();
    } finally {
      sqlite.close();
    }
  });

  it('enforces HIGH-1 reminder_deliveries state-machine and weekly_summary constraints (SQLite 3)', () => {
    const sqlite = createInMemorySqliteDb(tables);
    try {
      const now = '2026-12-24T09:00:00.000Z';
      const lease = '2026-12-24T09:02:00.000Z';
      const retryAt = '2026-12-24T09:01:00.000Z';
      const userId = '550e8400-e29b-41d4-a716-446655440000';
      const workerId = '550e8400-e29b-41d4-a716-446655440999';

      const insertRem = sqlite.prepare(
        `INSERT INTO reminder_deliveries (
           id, user_id, reminder_type, scheduled_for_date, slot_key, dedupe_key,
           status, locked_by, lease_expires_at, attempt_count, max_attempts,
           next_retry_at, telegram_message_id, error_code, sent_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );

      // Valid rows for all 5 states + weekly_summary type
      insertRem.run(
        'r-pending-0', userId, 'weekly_summary', '2026-12-27', 'SUN-09:00', 'd-1',
        'pending', null, null, 0, 3, null, null, null, null, now, now,
      );
      insertRem.run(
        'r-pending-retry', userId, 'daily_digest', '2026-12-24', '09:00', 'd-2',
        'pending', null, null, 1, 3, retryAt, null, 'TELEGRAM_429', null, now, now,
      );
      insertRem.run(
        'r-processing', userId, 'deadline_warning', '2026-12-24', '09:00', 'd-3',
        'processing', workerId, lease, 1, 3, null, null, null, null, now, now,
      );
      insertRem.run(
        'r-sent', userId, 'streak_risk', '2026-12-24', '20:00', 'd-4',
        'sent', null, null, 1, 3, null, 1024, null, now, now, now,
      );
      insertRem.run(
        'r-failed', userId, 'daily_digest', '2026-12-24', '09:00', 'd-5',
        'failed', null, null, 1, 3, null, null, 'LEASE_EXPIRED_AMBIGUOUS', null, now, now,
      );
      insertRem.run(
        'r-skipped', userId, 'weekly_summary', '2026-12-27', 'SUN-09:00', 'd-6',
        'skipped', null, null, 0, 3, null, null, null, null, now, now,
      );

      // Invalid state-machine rows
      const invalidCases: unknown[][] = [
        // processing with attempt_count = 0
        ['bad-1', userId, 'daily_digest', '2026-12-24', '09:00', 'b-1', 'processing', workerId, lease, 0, 3, null, null, null, null, now, now],
        // processing without locked_by
        ['bad-2', userId, 'daily_digest', '2026-12-24', '09:00', 'b-2', 'processing', null, lease, 1, 3, null, null, null, null, now, now],
        // processing with whitespace locked_by
        ['bad-3', userId, 'daily_digest', '2026-12-24', '09:00', 'b-3', 'processing', '   ', lease, 1, 3, null, null, null, null, now, now],
        // processing with next_retry_at set
        ['bad-4', userId, 'daily_digest', '2026-12-24', '09:00', 'b-4', 'processing', workerId, lease, 1, 3, retryAt, null, null, null, now, now],
        // pending with exhausted attempts (attempt_count === max_attempts)
        ['bad-5', userId, 'daily_digest', '2026-12-24', '09:00', 'b-5', 'pending', null, null, 3, 3, null, null, null, null, now, now],
        // pending with stale lock
        ['bad-6', userId, 'daily_digest', '2026-12-24', '09:00', 'b-6', 'pending', workerId, null, 0, 3, null, null, null, null, now, now],
        // sent without sent_at
        ['bad-7', userId, 'daily_digest', '2026-12-24', '09:00', 'b-7', 'sent', null, null, 1, 3, null, 42, null, null, now, now],
        // sent with stale lock
        ['bad-8', userId, 'daily_digest', '2026-12-24', '09:00', 'b-8', 'sent', workerId, null, 1, 3, null, 42, null, now, now, now],
        // sent with next_retry_at
        ['bad-9', userId, 'daily_digest', '2026-12-24', '09:00', 'b-9', 'sent', null, null, 1, 3, retryAt, 42, null, now, now, now],
        // failed without error_code
        ['bad-10', userId, 'daily_digest', '2026-12-24', '09:00', 'b-10', 'failed', null, null, 1, 3, null, null, null, null, now, now],
        // failed with whitespace error_code
        ['bad-11', userId, 'daily_digest', '2026-12-24', '09:00', 'b-11', 'failed', null, null, 1, 3, null, null, '  ', null, now, now],
        // failed with sent_at set
        ['bad-12', userId, 'daily_digest', '2026-12-24', '09:00', 'b-12', 'failed', null, null, 1, 3, null, null, 'ERR', now, now, now],
        // failed with next_retry_at set
        ['bad-13', userId, 'daily_digest', '2026-12-24', '09:00', 'b-13', 'failed', null, null, 1, 3, retryAt, null, 'ERR', null, now, now],
        // skipped with locked_by set
        ['bad-14', userId, 'daily_digest', '2026-12-24', '09:00', 'b-14', 'skipped', workerId, null, 0, 3, null, null, null, null, now, now],
        // skipped with sent_at set
        ['bad-15', userId, 'daily_digest', '2026-12-24', '09:00', 'b-15', 'skipped', null, null, 0, 3, null, null, null, now, now, now],
        // non-sent with telegram_message_id
        ['bad-16', userId, 'daily_digest', '2026-12-24', '09:00', 'b-16', 'failed', null, null, 1, 3, null, 55, 'ERR', null, now, now],
        // empty whitespace slot_key
        ['bad-17', userId, 'daily_digest', '2026-12-24', '   ', 'b-17', 'pending', null, null, 0, 3, null, null, null, null, now, now],
        // attempt_count > max_attempts
        ['bad-18', userId, 'daily_digest', '2026-12-24', '09:00', 'b-18', 'failed', null, null, 4, 3, null, null, 'ERR', null, now, now],
        // unknown reminder_type
        ['bad-19', userId, 'unknown_type', '2026-12-24', '09:00', 'b-19', 'pending', null, null, 0, 3, null, null, null, null, now, now],
      ];

      for (const row of invalidCases) {
        expect(() => insertRem.run(...(row as Parameters<typeof insertRem.run>))).toThrow();
      }
    } finally {
      sqlite.close();
    }
  });

  it('enforces HIGH-2 dates/timestamps, MED-1 booleans, MED-2 task weekdays JSON, and user/goal bounds (SQLite 3)', () => {
    const sqlite = createInMemorySqliteDb(tables);
    try {
      const now = '2026-12-24T12:00:00.000Z';
      const userId = '550e8400-e29b-41d4-a716-446655440000';
      const goalId = '550e8400-e29b-41d4-a716-446655440001';

      // Valid user with leap-year timestamp
      sqlite
        .prepare(
          `INSERT INTO users (id, telegram_id, first_name, last_active_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(userId, 123456789, 'Ali', '2024-02-29T23:59:59.999Z', now, now);

      // MED-1: boolean columns reject 2 and -1
      for (const badBool of [2, -1]) {
        expect(() =>
          sqlite
            .prepare(
              `INSERT INTO users (id, telegram_id, first_name, reminder_enabled, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?)`,
            )
            .run(`u-b1-${badBool}`, 1000 + Math.abs(badBool), 'Bad', badBool, now, now),
        ).toThrow();

        expect(() =>
          sqlite
            .prepare(
              `INSERT INTO users (id, telegram_id, first_name, weekly_summary_enabled, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?)`,
            )
            .run(`u-b2-${badBool}`, 2000 + Math.abs(badBool), 'Bad', badBool, now, now),
        ).toThrow();
      }

      // Empty language_code or timezone rejected
      expect(() =>
        sqlite
          .prepare(
            `INSERT INTO users (id, telegram_id, first_name, language_code, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run('u-lang', 3001, 'Bad', '  ', now, now),
      ).toThrow();
      expect(() =>
        sqlite
          .prepare(
            `INSERT INTO users (id, telegram_id, first_name, timezone, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run('u-tz', 3002, 'Bad', '   ', now, now),
      ).toThrow();

      // HIGH-2: invalid UTC timestamps rejected
      const badTimestamps = [
        '2026-12-24T09:00:00Z', // missing milliseconds
        '2026-12-24T09:00:00.000+05:00', // non-Z offset
        '2026-12-24T24:00:00.000Z', // hour 24
        '2026-12-24T12:60:00.000Z', // minute 60
        '2026-02-29T12:00:00.000Z', // non-leap Feb 29
        '2026-12-24 12:00:00.000Z', // space instead of T
        'not-a-timestamp',
      ];
      badTimestamps.forEach((ts, idx) => {
        expect(() =>
          sqlite
            .prepare(
              `INSERT INTO users (id, telegram_id, first_name, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?)`,
            )
            .run(`u-ts-${idx}`, 4000 + idx, 'BadTs', ts, now),
        ).toThrow();
      });

      // Valid goal with leap-day start_date
      const insertGoal = sqlite.prepare(
        `INSERT INTO goals (
           id, user_id, title, goal_type, metric_mode, metric_direction, unit,
           start_value_x100, target_value_x100, current_value_x100, start_date, deadline_date,
           created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      insertGoal.run(
        goalId, userId, 'Kitob', 'reading', 'cumulative', 'increase', 'pages',
        0, 45000, 0, '2024-02-29', '2026-12-31', now, now,
      );

      // HIGH-2: invalid calendar dates rejected by goals CHECK
      const badDates = ['2026-02-29', '2026-04-31', '2026-13-01', '2026-00-10', '2026-1-5', 'not-a-date'];
      badDates.forEach((badDate, idx) => {
        expect(() =>
          insertGoal.run(
            `g-date-${idx}`, userId, 'BadDate', 'custom', 'cumulative', 'increase', 'pts',
            0, 1000, 0, '2026-01-01', badDate, now, now,
          ),
        ).toThrow();
      });

      // MED-2: tasks scheduled_weekdays JSON constraints
      const insertTask = sqlite.prepare(
        `INSERT INTO tasks (
           id, user_id, goal_id, title, recurrence_type, scheduled_weekdays,
           weekly_target_count, due_date, progress_mode, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      // Valid weekly with matching JSON array + count, and weekly with count only
      insertTask.run('t-ok-1', userId, goalId, 'Run', 'weekly', '[1,3,5]', 3, null, 'habit', now, now);
      insertTask.run('t-ok-2', userId, goalId, 'Read', 'weekly', null, 4, null, 'habit', now, now);

      // Invalid scheduled_weekdays JSON cases
      const badTaskSchedules: Array<[string | null, number | null]> = [
        ['[]', null], // empty array
        ['{}', null], // JSON object, not array
        ['not-json', null], // malformed JSON
        ['[1,2,3,4,5,6,7,8]', null], // > 7 items
        ['[1,3]', 3], // length mismatch with weekly_target_count
      ];
      badTaskSchedules.forEach(([weekdays, count], idx) => {
        expect(() =>
          insertTask.run(
            `t-bad-${idx}`, userId, goalId, 'BadWeekly', 'weekly', weekdays,
            count, null, 'habit', now, now,
          ),
        ).toThrow();
      });
    } finally {
      sqlite.close();
    }
  });
});
