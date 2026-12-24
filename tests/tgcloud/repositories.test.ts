import { describe, expect, it } from 'vitest';
import { createTgCloudDbAdapter } from '../../tgcloud/lib/adapters/db.js';
import { createRepositories } from '../../tgcloud/lib/repositories/index.js';
import { createSqliteTestDbAdapter } from './helpers/sqlite-db-adapter.js';

const NOW = '2026-12-24T09:00:00.000Z';
const LATER = '2026-12-24T09:05:00.000Z';
const USER_A = '550e8400-e29b-41d4-a716-446655440001';
const USER_B = '550e8400-e29b-41d4-a716-446655440002';
const GOAL_A = '550e8400-e29b-41d4-a716-446655440010';
const GOAL_B = '550e8400-e29b-41d4-a716-446655440020';
const MS_A = '550e8400-e29b-41d4-a716-446655440030';
const TASK_A = '550e8400-e29b-41d4-a716-446655440040';

describe('tgcloud/lib/repositories — atomic SQLite 3 queries, ownership, and concurrency', () => {
  it('enforces strict user ownership across goals, milestones, tasks, and check-ins (no FKs)', async () => {
    const sqlite = createSqliteTestDbAdapter();
    try {
      const repos = createRepositories(createTgCloudDbAdapter(sqlite));

      await repos.users.upsertFromTelegramUser({
        id: USER_A,
        telegram_id: 1001,
        first_name: 'Alice',
        now: NOW,
      });
      await repos.users.upsertFromTelegramUser({
        id: USER_B,
        telegram_id: 1002,
        first_name: 'Bob',
        now: NOW,
      });

      // Re-login preserves settings while updating profile
      await repos.users.updateSettings(USER_A, { timezone: 'Europe/London', reminder_enabled: false }, LATER);
      const relogged = await repos.users.upsertFromTelegramUser({
        id: '550e8400-e29b-41d4-a716-446655449999',
        telegram_id: 1001,
        first_name: 'Alice Updated',
        now: LATER,
      });
      expect(relogged?.id).toBe(USER_A);
      expect(relogged?.first_name).toBe('Alice Updated');
      expect(relogged?.timezone).toBe('Europe/London');
      expect(relogged?.reminder_enabled).toBe(false);

      await repos.goals.create({
        id: GOAL_A,
        user_id: USER_A,
        title: 'Alice Goal',
        goal_type: 'reading',
        metric_mode: 'cumulative',
        metric_direction: 'increase',
        unit: 'pages',
        start_value_x100: 0,
        target_value_x100: 30000,
        start_date: '2026-12-01',
        deadline_date: '2026-12-31',
        created_at: NOW,
        updated_at: NOW,
      });
      await repos.goals.create({
        id: GOAL_B,
        user_id: USER_B,
        title: 'Bob Goal',
        goal_type: 'reading',
        metric_mode: 'cumulative',
        metric_direction: 'increase',
        unit: 'pages',
        start_value_x100: 0,
        target_value_x100: 20000,
        start_date: '2026-12-01',
        deadline_date: '2026-12-31',
        created_at: NOW,
        updated_at: NOW,
      });

      // User B cannot see, update, archive, or add milestones/tasks/check-ins to User A's goal
      expect(await repos.goals.findByIdForUser(USER_B, GOAL_A)).toBeNull();
      expect(await repos.goals.updateForUser(USER_B, GOAL_A, { title: 'Hacked' }, { now: LATER })).toBeNull();
      expect(await repos.goals.archiveForUser(USER_B, GOAL_A, LATER)).toBeNull();

      expect(
        await repos.milestones.createAtomicForUser({
          id: MS_A,
          user_id: USER_B,
          goal_id: GOAL_A,
          title: 'Cross-user milestone',
          created_at: NOW,
          updated_at: NOW,
        }),
      ).toBeNull();

      // User A creates milestone and task under GOAL_A
      const ms = await repos.milestones.createAtomicForUser({
        id: MS_A,
        user_id: USER_A,
        goal_id: GOAL_A,
        title: 'Chapter 5',
        created_at: NOW,
        updated_at: NOW,
      });
      expect(ms?.id).toBe(MS_A);

      // User B cannot attach task to User A's goal or milestone
      expect(
        await repos.tasks.createAtomicForUser({
          id: TASK_A,
          user_id: USER_B,
          goal_id: GOAL_B,
          milestone_id: MS_A,
          title: 'Cross-milestone task',
          recurrence_type: 'daily',
          progress_mode: 'cumulative',
          created_at: NOW,
          updated_at: NOW,
        }),
      ).toBeNull();

      const task = await repos.tasks.createAtomicForUser({
        id: TASK_A,
        user_id: USER_A,
        goal_id: GOAL_A,
        milestone_id: MS_A,
        title: 'Read daily',
        recurrence_type: 'daily',
        progress_mode: 'cumulative',
        created_at: NOW,
        updated_at: NOW,
      });
      expect(task?.milestone_id).toBe(MS_A);

      // Deleting milestone detaches tasks.milestone_id = NULL first
      const deletedMs = await repos.milestones.deleteForUser(USER_A, MS_A, LATER);
      expect(deletedMs?.id).toBe(MS_A);
      const detachedTask = await repos.tasks.findByIdForUser(USER_A, TASK_A);
      expect(detachedTask?.milestone_id).toBeNull();

      // User B cannot insert check-in against User A's goal or task
      const crossCheckIn = await repos.checkIns.insertAtomicForUser({
        id: '550e8400-e29b-41d4-a716-446655440099',
        user_id: USER_B,
        goal_id: GOAL_A,
        task_id: TASK_A,
        entry_type: 'cumulative',
        occurred_on: '2026-12-24',
        status: 'done',
        value_delta_x100: 1000,
        idempotency_key: '7c9e6679-7425-40de-944b-e07fc1f90ae1',
        created_at: NOW,
        updated_at: NOW,
      });
      expect(crossCheckIn.inserted).toBe(false);
    } finally {
      sqlite.close();
    }
  });

  it('guarantees atomic idempotency, concurrent zero-lost-update recompute, and soft-delete guards', async () => {
    const sqlite = createSqliteTestDbAdapter();
    try {
      const repos = createRepositories(createTgCloudDbAdapter(sqlite));

      await repos.users.upsertFromTelegramUser({
        id: USER_A,
        telegram_id: 2001,
        first_name: 'Alice',
        now: NOW,
      });

      await repos.goals.create({
        id: GOAL_A,
        user_id: USER_A,
        title: 'Debt payoff',
        goal_type: 'savings',
        metric_mode: 'cumulative',
        metric_direction: 'decrease',
        unit: 'UZS',
        start_value_x100: 500000, // 5000.00
        target_value_x100: 0,
        start_date: '2026-12-01',
        deadline_date: '2026-12-31',
        created_at: NOW,
        updated_at: NOW,
      });

      // Two check-ins inserted before recompute (simulating interleaved concurrency)
      const c1 = await repos.checkIns.insertAtomicForUser({
        id: '550e8400-e29b-41d4-a716-446655440101',
        user_id: USER_A,
        goal_id: GOAL_A,
        entry_type: 'cumulative',
        occurred_on: '2026-12-24',
        status: 'done',
        value_delta_x100: 120050, // 1200.50
        idempotency_key: '7c9e6679-7425-40de-944b-e07fc1f90ae1',
        created_at: NOW,
        updated_at: NOW,
      });
      const c2 = await repos.checkIns.insertAtomicForUser({
        id: '550e8400-e29b-41d4-a716-446655440102',
        user_id: USER_A,
        goal_id: GOAL_A,
        entry_type: 'cumulative',
        occurred_on: '2026-12-24',
        status: 'partial',
        value_delta_x100: 79950, // 799.50
        idempotency_key: '7c9e6679-7425-40de-944b-e07fc1f90ae2',
        created_at: LATER,
        updated_at: LATER,
      });
      // Duplicate idempotency_key rejected silently by ON CONFLICT DO NOTHING
      const c1Dup = await repos.checkIns.insertAtomicForUser({
        id: '550e8400-e29b-41d4-a716-446655440103',
        user_id: USER_A,
        goal_id: GOAL_A,
        entry_type: 'cumulative',
        occurred_on: '2026-12-24',
        status: 'done',
        value_delta_x100: 120050,
        idempotency_key: '7c9e6679-7425-40de-944b-e07fc1f90ae1',
        created_at: LATER,
        updated_at: LATER,
      });

      expect(c1.inserted).toBe(true);
      expect(c2.inserted).toBe(true);
      expect(c1Dup.inserted).toBe(false);

      // Single-statement correlated-subquery recompute captures BOTH check-ins: 5000 - 2000 = 3000
      const updated = await repos.goals.recomputeCurrentValueAtomic(USER_A, GOAL_A, { now: LATER });
      expect(updated?.current_value_x100).toBe(300000);
      expect(updated?.current_value).toBe(3000);
      expect(updated?.version).toBe(1);

      // Void c2 and recompute -> 5000 - 1200.50 = 3799.50
      const voided = await repos.checkIns.voidForUser(USER_A, c2.row!.id, LATER);
      expect(voided?.voided_at).toBe(LATER);
      // Double void is idempotent (returns null)
      expect(await repos.checkIns.voidForUser(USER_A, c2.row!.id, LATER)).toBeNull();

      const afterVoid = await repos.goals.recomputeCurrentValueAtomic(USER_A, GOAL_A, { now: LATER });
      expect(afterVoid?.current_value_x100).toBe(379950);
      expect(afterVoid?.version).toBe(2);

      // Archive goal -> subsequent check-ins blocked atomically
      await repos.goals.archiveForUser(USER_A, GOAL_A, LATER);
      const blockedCheckIn = await repos.checkIns.insertAtomicForUser({
        id: '550e8400-e29b-41d4-a716-446655440104',
        user_id: USER_A,
        goal_id: GOAL_A,
        entry_type: 'cumulative',
        occurred_on: '2026-12-24',
        status: 'done',
        value_delta_x100: 500,
        idempotency_key: '7c9e6679-7425-40de-944b-e07fc1f90ae9',
        created_at: LATER,
        updated_at: LATER,
      });
      expect(blockedCheckIn.inserted).toBe(false);
    } finally {
      sqlite.close();
    }
  });

  it('enforces reminder deduplication, single-winner claim, fencing token, and AT-MOST-ONCE stale lease reaper', async () => {
    const sqlite = createSqliteTestDbAdapter();
    try {
      const repos = createRepositories(createTgCloudDbAdapter(sqlite));
      const dedupeKey = `${USER_A}:daily_digest:2026-12-24:09:00`;

      const first = await repos.reminders.enqueueDeduplicated({
        id: '550e8400-e29b-41d4-a716-446655440201',
        user_id: USER_A,
        reminder_type: 'daily_digest',
        scheduled_for_date: '2026-12-24',
        slot_key: '09:00',
        dedupe_key: dedupeKey,
        now: NOW,
      });
      const dup = await repos.reminders.enqueueDeduplicated({
        id: '550e8400-e29b-41d4-a716-446655440202',
        user_id: USER_A,
        reminder_type: 'daily_digest',
        scheduled_for_date: '2026-12-24',
        slot_key: '09:00',
        dedupe_key: dedupeKey,
        now: NOW,
      });
      expect(first.inserted).toBe(true);
      expect(dup.inserted).toBe(false);

      // Two workers race to claim -> only worker-1 wins
      const leaseExp = '2026-12-24T09:02:00.000Z';
      const win1 = await repos.reminders.claimAtomic(first.row!.id, {
        workerId: 'worker-1',
        leaseExpiresAt: leaseExp,
        now: NOW,
      });
      const lose2 = await repos.reminders.claimAtomic(first.row!.id, {
        workerId: 'worker-2',
        leaseExpiresAt: leaseExp,
        now: NOW,
      });
      expect(win1?.status).toBe('processing');
      expect(win1?.attempt_count).toBe(1);
      expect(lose2).toBeNull();

      // Wrong fencing token cannot finalize
      expect(
        await repos.reminders.markSentAtomic(first.row!.id, {
          workerId: 'worker-2',
          telegramMessageId: 777,
          now: NOW,
        }),
      ).toBeNull();

      // Stale lease reaper marks expired processing row as failed LEASE_EXPIRED_AMBIGUOUS (NOT pending!)
      const reaped = await repos.reminders.reapStaleLeasesAtomic('2026-12-24T09:03:00.000Z');
      expect(reaped).toHaveLength(1);

      const afterReap = await repos.reminders.findById(first.row!.id);
      expect(afterReap?.status).toBe('failed');
      expect(afterReap?.error_code).toBe('LEASE_EXPIRED_AMBIGUOUS');
      expect(afterReap?.locked_by).toBeNull();
      expect(afterReap?.lease_expires_at).toBeNull();

      // Zombie worker-1 arriving late cannot overwrite reaped status
      expect(
        await repos.reminders.markSentAtomic(first.row!.id, {
          workerId: 'worker-1',
          telegramMessageId: 888,
          now: '2026-12-24T09:04:00.000Z',
        }),
      ).toBeNull();
    } finally {
      sqlite.close();
    }
  });
});
