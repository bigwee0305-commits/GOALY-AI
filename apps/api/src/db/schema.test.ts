import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from '@neondatabase/serverless';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDb, getDatabaseUrl, withDb } from './index.js';
import {
  checkIns,
  goals,
  milestones,
  reminderDeliveries,
  tasks,
  users,
} from './schema.js';

const CURRENT_DIR = dirname(fileURLToPath(import.meta.url));
const DRIZZLE_DIR = resolve(CURRENT_DIR, '../../drizzle');

describe('Drizzle PostgreSQL schema metadata', () => {
  it('defines all 6 MVP tables with expected names and composite uniques', () => {
    const usersCfg = getTableConfig(users);
    const goalsCfg = getTableConfig(goals);
    const milestonesCfg = getTableConfig(milestones);
    const tasksCfg = getTableConfig(tasks);
    const checkInsCfg = getTableConfig(checkIns);
    const remindersCfg = getTableConfig(reminderDeliveries);

    expect(usersCfg.name).toBe('users');
    expect(goalsCfg.name).toBe('goals');
    expect(milestonesCfg.name).toBe('milestones');
    expect(tasksCfg.name).toBe('tasks');
    expect(checkInsCfg.name).toBe('check_ins');
    expect(remindersCfg.name).toBe('reminder_deliveries');

    expect(usersCfg.uniqueConstraints.map((u) => u.name)).toContain('uq_users_telegram_id');
    expect(goalsCfg.uniqueConstraints.map((u) => u.name)).toContain('uq_goals_id_user');
    expect(milestonesCfg.uniqueConstraints.map((u) => u.name)).toContain(
      'uq_milestones_id_user_goal',
    );
    expect(tasksCfg.uniqueConstraints.map((u) => u.name)).toContain('uq_tasks_id_user_goal');
    expect(checkInsCfg.uniqueConstraints.map((u) => u.name)).toContain(
      'uq_checkins_user_idempotency',
    );
    expect(remindersCfg.uniqueConstraints.map((u) => u.name)).toContain('uq_reminder_dedupe_key');
  });

  it('keeps check_ins idempotency_key NOT NULL and allows multiple check-ins per day', () => {
    const checkInsCfg = getTableConfig(checkIns);
    const idempotencyCol = checkInsCfg.columns.find((col) => col.name === 'idempotency_key');
    expect(idempotencyCol?.notNull).toBe(true);

    // Ensure no daily per-task unique constraint exists on check_ins
    const uniqueColSets = checkInsCfg.uniqueConstraints.map((u) =>
      u.columns.map((c) => c.name).join(','),
    );
    expect(uniqueColSets).toContain('user_id,idempotency_key');
    expect(uniqueColSets).not.toContain('user_id,task_id,occurred_on');
  });

  it('defines required CHECK constraints on all 6 tables', () => {
    expect(getTableConfig(users).checks.map((c) => c.name)).toEqual(
      expect.arrayContaining([
        'chk_users_telegram_id_pos',
        'chk_users_first_name_nonempty',
        'chk_users_reminder_time_fmt',
      ]),
    );
    expect(getTableConfig(goals).checks.map((c) => c.name)).toEqual(
      expect.arrayContaining([
        'chk_goals_dates',
        'chk_goals_maintain_measurement',
        'chk_goals_direction_values',
        'chk_goals_habit_rules',
        'chk_goals_soft_delete_status',
      ]),
    );
    expect(getTableConfig(tasks).checks.map((c) => c.name)).toEqual(
      expect.arrayContaining([
        'chk_tasks_weekly_target_count',
        'chk_tasks_scheduled_weekdays',
        'chk_tasks_recurrence_schedule',
        'chk_tasks_target_amount',
        'chk_tasks_soft_delete_status',
      ]),
    );
    expect(getTableConfig(checkIns).checks.map((c) => c.name)).toEqual(
      expect.arrayContaining([
        'chk_checkins_no_measurement_partial',
        'chk_checkins_cumulative_values',
        'chk_checkins_measurement_values',
        'chk_checkins_habit_values',
      ]),
    );
    expect(getTableConfig(reminderDeliveries).checks.map((c) => c.name)).toEqual(
      expect.arrayContaining([
        'chk_reminder_attempts',
        'chk_reminder_processing_lock',
        'chk_reminder_sent_at',
      ]),
    );
  });
});

describe('Drizzle SQL migrations static verification', () => {
  it('registers ordered migrations in meta/_journal.json and includes PG15 FKs + triggers', () => {
    const journalRaw = readFileSync(resolve(DRIZZLE_DIR, 'meta/_journal.json'), 'utf8');
    const journal = JSON.parse(journalRaw) as { entries: Array<{ idx: number; tag: string }> };

    expect(journal.entries.length).toBeGreaterThanOrEqual(2);
    expect(journal.entries[0]?.idx).toBe(0);
    expect(journal.entries[1]?.tag).toBe('0001_pg15_composite_fks_and_triggers');

    const sqlFiles = journal.entries.map((entry) =>
      readFileSync(resolve(DRIZZLE_DIR, `${entry.tag}.sql`), 'utf8'),
    );
    const fullSql = sqlFiles.join('\n');

    // All 6 tables present
    for (const tableName of [
      'users',
      'goals',
      'milestones',
      'tasks',
      'check_ins',
      'reminder_deliveries',
    ]) {
      expect(fullSql).toContain(`CREATE TABLE "${tableName}"`);
    }

    // PG15+ column-list ON DELETE SET NULL composite foreign keys
    expect(fullSql).toContain(
      'FOREIGN KEY ("milestone_id", "user_id", "goal_id")',
    );
    expect(fullSql).toContain('ON DELETE SET NULL ("milestone_id")');

    expect(fullSql).toContain(
      'FOREIGN KEY ("task_id", "user_id", "goal_id")',
    );
    expect(fullSql).toContain('ON DELETE SET NULL ("task_id")');

    expect(fullSql).toContain(
      'FOREIGN KEY ("goal_id", "user_id")',
    );
    expect(fullSql).toContain('ON DELETE SET NULL ("goal_id")');

    // updated_at function and triggers on all 6 tables
    expect(fullSql).toContain('CREATE OR REPLACE FUNCTION "public"."set_updated_at"()');
    for (const triggerName of [
      'trg_users_set_updated_at',
      'trg_goals_set_updated_at',
      'trg_milestones_set_updated_at',
      'trg_tasks_set_updated_at',
      'trg_check_ins_set_updated_at',
      'trg_reminder_deliveries_set_updated_at',
    ]) {
      expect(fullSql).toContain(`CREATE TRIGGER "${triggerName}"`);
    }
  });
});

describe('Neon WebSocket Pool helper lifecycle', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('requires DATABASE_URL from environment bindings', () => {
    expect(() => getDatabaseUrl({})).toThrow('DATABASE_URL environment binding is required');
    expect(() => getDatabaseUrl({ DATABASE_URL: '   ' })).toThrow(
      'DATABASE_URL environment binding is required',
    );
    expect(getDatabaseUrl({ DATABASE_URL: '  postgresql://example/db  ' })).toBe(
      'postgresql://example/db',
    );
  });

  it('closes Neon Pool in withDb both on success and on thrown error', async () => {
    const endSpy = vi.spyOn(Pool.prototype, 'end').mockResolvedValue(undefined);

    const handle = createDb('postgresql://user:pass@localhost:5432/testdb');
    expect(handle.db).toBeDefined();
    expect(handle.pool).toBeInstanceOf(Pool);
    await handle.close();
    expect(endSpy).toHaveBeenCalledTimes(1);

    const result = await withDb({ DATABASE_URL: 'postgresql://user:pass@localhost:5432/testdb' }, async () => {
      return 'ok';
    });
    expect(result).toBe('ok');
    expect(endSpy).toHaveBeenCalledTimes(2);

    await expect(
      withDb({ DATABASE_URL: 'postgresql://user:pass@localhost:5432/testdb' }, async () => {
        throw new Error('simulated failure');
      }),
    ).rejects.toThrow('simulated failure');
    expect(endSpy).toHaveBeenCalledTimes(3);
  });
});
