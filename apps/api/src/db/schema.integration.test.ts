import { eq, sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { withDb, withTransaction } from './index.js';
import {
  checkIns,
  goals,
  milestones,
  reminderDeliveries,
  tasks,
  users,
} from './schema.js';

/**
 * Haqiqiy PostgreSQL 15+ / Neon integration testlari.
 * Faqat TEST_DATABASE_URL muhit o'zgaruvchisi berilganda ishga tushadi;
 * aks holda Vitest ularni aniq "skipped" deb belgilaydi.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL?.trim();

describe.runIf(Boolean(TEST_DATABASE_URL))('PostgreSQL/Neon database integration tests', () => {
  const bindings = { DATABASE_URL: TEST_DATABASE_URL };
  const createdUserIds: string[] = [];

  function randomTelegramId(): number {
    return Math.floor(1_000_000_000 + Math.random() * 8_000_000_000);
  }

  afterAll(async () => {
    if (createdUserIds.length === 0) return;
    await withDb(bindings, async (db) => {
      for (const userId of createdUserIds) {
        await db.delete(users).where(eq(users.id, userId));
      }
    });
  });

  it('rejects cross-user and cross-goal FK ownership violations', async () => {
    await withDb(bindings, async (db) => {
      const [userA] = await db
        .insert(users)
        .values({ telegram_id: randomTelegramId(), first_name: 'User A' })
        .returning();
      const [userB] = await db
        .insert(users)
        .values({ telegram_id: randomTelegramId(), first_name: 'User B' })
        .returning();
      createdUserIds.push(userA!.id, userB!.id);

      const [goalA1] = await db
        .insert(goals)
        .values({
          user_id: userA!.id,
          title: 'Goal A1',
          goal_type: 'reading',
          metric_mode: 'cumulative',
          metric_direction: 'increase',
          unit: 'pages',
          start_value: '0',
          target_value: '300',
          start_date: '2026-12-01',
          deadline_date: '2026-12-31',
        })
        .returning();

      const [goalA2] = await db
        .insert(goals)
        .values({
          user_id: userA!.id,
          title: 'Goal A2',
          goal_type: 'savings',
          metric_mode: 'cumulative',
          metric_direction: 'increase',
          unit: 'UZS',
          start_value: '0',
          target_value: '1000000',
          start_date: '2026-12-01',
          deadline_date: '2026-12-31',
        })
        .returning();

      const [milestoneA2] = await db
        .insert(milestones)
        .values({
          user_id: userA!.id,
          goal_id: goalA2!.id,
          title: 'Milestone on Goal A2',
        })
        .returning();

      // Task on Goal A1 cannot reference Milestone on Goal A2
      await expect(
        db.insert(tasks).values({
          user_id: userA!.id,
          goal_id: goalA1!.id,
          milestone_id: milestoneA2!.id,
          title: 'Cross-goal task',
          recurrence_type: 'daily',
          progress_mode: 'cumulative',
        }),
      ).rejects.toThrow();

      // User B cannot create task on User A's goal
      await expect(
        db.insert(tasks).values({
          user_id: userB!.id,
          goal_id: goalA1!.id,
          title: 'Cross-user task',
          recurrence_type: 'daily',
          progress_mode: 'cumulative',
        }),
      ).rejects.toThrow();

      const [taskA2] = await db
        .insert(tasks)
        .values({
          user_id: userA!.id,
          goal_id: goalA2!.id,
          title: 'Valid Task A2',
          recurrence_type: 'daily',
          progress_mode: 'cumulative',
        })
        .returning();

      // Check-in on Goal A1 cannot reference Task from Goal A2
      await expect(
        db.insert(checkIns).values({
          user_id: userA!.id,
          goal_id: goalA1!.id,
          task_id: taskA2!.id,
          entry_type: 'cumulative',
          occurred_on: '2026-12-24',
          status: 'done',
          value_delta: '10',
          idempotency_key: crypto.randomUUID(),
        }),
      ).rejects.toThrow();

      // Reminder for User B cannot reference Goal owned by User A
      await expect(
        db.insert(reminderDeliveries).values({
          user_id: userB!.id,
          goal_id: goalA1!.id,
          reminder_type: 'deadline_warning',
          scheduled_for_date: '2026-12-24',
          slot_key: '3d_before',
          dedupe_key: `${userB!.id}:deadline_warning:2026-12-24:${crypto.randomUUID()}`,
        }),
      ).rejects.toThrow();
    });
  });

  it('executes PG15 ON DELETE SET NULL (task_id / milestone_id / goal_id) without altering NOT NULL columns and cascades user deletion', async () => {
    await withDb(bindings, async (db) => {
      const [user] = await db
        .insert(users)
        .values({ telegram_id: randomTelegramId(), first_name: 'Cascade User' })
        .returning();
      createdUserIds.push(user!.id);

      const [goal] = await db
        .insert(goals)
        .values({
          user_id: user!.id,
          title: 'Test Goal',
          goal_type: 'reading',
          metric_mode: 'cumulative',
          metric_direction: 'increase',
          unit: 'pages',
          start_value: '0',
          target_value: '100',
          start_date: '2026-12-01',
          deadline_date: '2026-12-31',
        })
        .returning();

      const [milestone] = await db
        .insert(milestones)
        .values({ user_id: user!.id, goal_id: goal!.id, title: 'Halfway' })
        .returning();

      const [task] = await db
        .insert(tasks)
        .values({
          user_id: user!.id,
          goal_id: goal!.id,
          milestone_id: milestone!.id,
          title: 'Read 10 pages',
          recurrence_type: 'daily',
          progress_mode: 'cumulative',
        })
        .returning();

      const [checkIn] = await db
        .insert(checkIns)
        .values({
          user_id: user!.id,
          goal_id: goal!.id,
          task_id: task!.id,
          task_title_snapshot: task!.title,
          entry_type: 'cumulative',
          occurred_on: '2026-12-24',
          status: 'done',
          value_delta: '10',
          idempotency_key: crypto.randomUUID(),
        })
        .returning();

      const [reminder] = await db
        .insert(reminderDeliveries)
        .values({
          user_id: user!.id,
          goal_id: goal!.id,
          reminder_type: 'deadline_warning',
          scheduled_for_date: '2026-12-24',
          slot_key: '3d_before',
          dedupe_key: `${user!.id}:deadline_warning:2026-12-24:${crypto.randomUUID()}`,
        })
        .returning();

      // 1. Delete milestone -> tasks.milestone_id = NULL, user_id & goal_id intact
      await db.delete(milestones).where(eq(milestones.id, milestone!.id));
      const [taskAfterMilestoneDelete] = await db
        .select()
        .from(tasks)
        .where(eq(tasks.id, task!.id));
      expect(taskAfterMilestoneDelete?.milestone_id).toBeNull();
      expect(taskAfterMilestoneDelete?.user_id).toBe(user!.id);
      expect(taskAfterMilestoneDelete?.goal_id).toBe(goal!.id);

      // 2. Delete task -> check_ins.task_id = NULL, history intact
      await db.delete(tasks).where(eq(tasks.id, task!.id));
      const [checkInAfterTaskDelete] = await db
        .select()
        .from(checkIns)
        .where(eq(checkIns.id, checkIn!.id));
      expect(checkInAfterTaskDelete?.task_id).toBeNull();
      expect(checkInAfterTaskDelete?.user_id).toBe(user!.id);
      expect(checkInAfterTaskDelete?.goal_id).toBe(goal!.id);
      expect(checkInAfterTaskDelete?.task_title_snapshot).toBe('Read 10 pages');

      // 3. Delete goal -> reminder_deliveries.goal_id = NULL, row preserved
      await db.delete(goals).where(eq(goals.id, goal!.id));
      const [reminderAfterGoalDelete] = await db
        .select()
        .from(reminderDeliveries)
        .where(eq(reminderDeliveries.id, reminder!.id));
      expect(reminderAfterGoalDelete?.goal_id).toBeNull();
      expect(reminderAfterGoalDelete?.user_id).toBe(user!.id);

      // 4. Delete user -> cascades cleanly across all remaining child rows
      await db.delete(users).where(eq(users.id, user!.id));
      const remainingReminders = await db
        .select()
        .from(reminderDeliveries)
        .where(eq(reminderDeliveries.id, reminder!.id));
      expect(remainingReminders).toHaveLength(0);
    });
  });

  it('enforces CHECK constraints, updated_at trigger, and interactive SELECT FOR UPDATE transaction', async () => {
    await withDb(bindings, async (db) => {
      const [user] = await db
        .insert(users)
        .values({ telegram_id: randomTelegramId(), first_name: 'Trigger User' })
        .returning();
      createdUserIds.push(user!.id);

      // CHECK constraint: deadline_date < start_date rejected
      await expect(
        db.insert(goals).values({
          user_id: user!.id,
          title: 'Bad Dates',
          goal_type: 'custom',
          metric_mode: 'cumulative',
          metric_direction: 'increase',
          unit: 'pts',
          start_value: '0',
          target_value: '10',
          start_date: '2026-12-25',
          deadline_date: '2026-12-24',
        }),
      ).rejects.toThrow();

      // CHECK constraint: habit requires integer target_value >= 1 and start_value = 0
      await expect(
        db.insert(goals).values({
          user_id: user!.id,
          title: 'Bad Habit',
          goal_type: 'custom',
          metric_mode: 'habit',
          metric_direction: 'increase',
          unit: 'days',
          start_value: '0',
          target_value: '5.50',
          start_date: '2026-12-01',
          deadline_date: '2026-12-31',
        }),
      ).rejects.toThrow();

      const [goal] = await db
        .insert(goals)
        .values({
          user_id: user!.id,
          title: 'Measurement Goal',
          goal_type: 'weight',
          metric_mode: 'measurement',
          metric_direction: 'decrease',
          unit: 'kg',
          start_value: '88',
          target_value: '80',
          start_date: '2026-12-01',
          deadline_date: '2027-03-01',
        })
        .returning();

      // CHECK constraint: measurement + partial rejected
      await expect(
        db.insert(checkIns).values({
          user_id: user!.id,
          goal_id: goal!.id,
          entry_type: 'measurement',
          occurred_on: '2026-12-24',
          status: 'partial',
          recorded_value: '85',
          idempotency_key: crypto.randomUUID(),
        }),
      ).rejects.toThrow();

      // CHECK constraint: reminder processing without lock rejected
      await expect(
        db.insert(reminderDeliveries).values({
          user_id: user!.id,
          reminder_type: 'daily_digest',
          scheduled_for_date: '2026-12-24',
          slot_key: '09:00',
          dedupe_key: `${user!.id}:daily_digest:2026-12-24:${crypto.randomUUID()}`,
          status: 'processing',
        }),
      ).rejects.toThrow();

      // updated_at trigger verification
      const initialUpdatedAt = user!.updated_at.getTime();
      await new Promise((r) => setTimeout(r, 25));
      const [updatedUser] = await db
        .update(users)
        .set({ first_name: 'Updated Name' })
        .where(eq(users.id, user!.id))
        .returning();
      expect(updatedUser!.updated_at.getTime()).toBeGreaterThan(initialUpdatedAt);

      // Interactive transaction + SELECT ... FOR UPDATE over Neon WebSocket Pool
      const lockedTitle = await withTransaction(bindings, async (tx) => {
        const rows = await tx.execute(
          sql`SELECT title FROM goals WHERE id = ${goal!.id} AND user_id = ${user!.id} FOR UPDATE`,
        );
        return (rows.rows[0] as { title: string } | undefined)?.title;
      });
      expect(lockedTitle).toBe('Measurement Goal');
    });
  });
});
