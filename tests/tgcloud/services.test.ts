import { describe, expect, it, vi } from 'vitest';
import {
  classifyTelegramError,
  createClockAdapter,
  createTgCloudDbAdapter,
} from '../../tgcloud/lib/adapters/index.js';
import { ERROR_CODES } from '../../tgcloud/lib/constants.js';
import { isEndpointError } from '../../tgcloud/lib/errors.js';
import { createServices } from '../../tgcloud/lib/services/index.js';
import { createSqliteTestDbAdapter } from './helpers/sqlite-db-adapter.js';
import { BotApiError } from './helpers/tgcloud-sdk-harness.js';

function createTestEnv(initialIso = '2026-12-24T04:05:00.000Z') {
  let currentDate = new Date(initialIso);
  const sqlite = createSqliteTestDbAdapter();
  const sendMessage = vi.fn().mockResolvedValue({ message_id: 501 });
  const enqueue = vi.fn().mockResolvedValue(undefined);

  const services = createServices({
    db: createTgCloudDbAdapter(sqlite),
    botApi: { sendMessage, classifyError: classifyTelegramError },
    taskQueue: { enqueue, enqueuedCount: 0 },
    clock: createClockAdapter(() => currentDate),
  });

  return {
    services,
    sqlite,
    sendMessage,
    enqueue,
    setTime(iso: string) {
      currentDate = new Date(iso);
    },
  };
}

describe('Phase 3 End-to-End Services (real SQLite 3 + SDK adapters)', () => {
  it('handles Telegram auth context, rejects untrusted/missing initData, and updates user settings', async () => {
    const env = createTestEnv();
    try {
      await expect(env.services.auth.resolveMiniAppUser({})).rejects.toThrow();

      const user = await env.services.auth.resolveMiniAppUser({
        initData: { user: { id: 10001, first_name: 'Abbos', username: 'abbos_dev', language_code: 'uz' } },
      });
      expect(user.timezone).toBe('Asia/Tashkent');
      expect(user.weekly_summary_enabled).toBe(true);

      const updated = await env.services.auth.updateSettings(user.id, {
        timezone: 'Europe/Berlin',
        reminder_time_local: '08:30',
        weekly_summary_weekday: 1,
      });
      expect(updated.user.timezone).toBe('Europe/Berlin');
      expect(updated.user.reminder_time_local).toBe('08:30');
      expect(updated.user.weekly_summary_weekday).toBe(1);
    } finally {
      env.sqlite.close();
    }
  });

  it('creates goal with auto-plan, enforces MVP ai rejection, blocks cross-user IDOR, and heals cache drift', async () => {
    const env = createTestEnv('2026-12-25T05:00:00.000Z');
    try {
      const alice = await env.services.auth.resolveMiniAppUser({
        initData: { user: { id: 20001, first_name: 'Alice' } },
      });
      const bob = await env.services.auth.resolveMiniAppUser({
        initData: { user: { id: 20002, first_name: 'Bob' } },
      });

      // MVP rejects planning_mode: 'ai' cleanly
      await expect(
        env.services.goals.createGoal(alice, {
          title: 'AI goal',
          goal_type: 'reading',
          metric_mode: 'cumulative',
          metric_direction: 'increase',
          unit: 'pages',
          start_value: 0,
          target_value: 300,
          start_date: '2026-12-25',
          deadline_date: '2027-01-25',
          planning_mode: 'ai',
        }),
      ).rejects.toMatchObject({ parameters: { code: ERROR_CODES.INVALID_STATE } });

      // Valid reading goal auto-generates milestones and daily/weekly task
      const created = await env.services.goals.createGoal(alice, {
        title: 'Kitob o‘qish',
        goal_type: 'reading',
        metric_mode: 'cumulative',
        metric_direction: 'increase',
        unit: 'pages',
        start_value: 0,
        target_value: 300,
        start_date: '2026-12-25',
        deadline_date: '2027-01-25',
      });
      expect(created.milestones.length).toBeGreaterThanOrEqual(2);
      expect(created.tasks.length).toBe(1);

      const goalId = created.goal.id;
      const taskId = created.tasks[0]!.id;

      // Cross-user IDOR prevention: Bob cannot read, update, archive, check-in, or modify Alice's goal/task
      await expect(env.services.goals.getGoalDetail(bob, goalId)).rejects.toMatchObject({
        parameters: { code: ERROR_CODES.NOT_FOUND },
      });
      await expect(
        env.services.goals.updateGoal(bob, goalId, { title: 'Stolen' }),
      ).rejects.toMatchObject({ parameters: { code: ERROR_CODES.NOT_FOUND } });
      await expect(env.services.goals.archiveGoal(bob, goalId)).rejects.toMatchObject({
        parameters: { code: ERROR_CODES.NOT_FOUND },
      });
      await expect(
        env.services.checkIns.createCheckIn(bob, goalId, {
          task_id: taskId,
          status: 'done',
          value_delta: 20,
          occurred_on: '2026-12-25',
          idempotency_key: '7c9e6679-7425-40de-944b-e07fc1f90ae1',
        }),
      ).rejects.toMatchObject({ parameters: { code: ERROR_CODES.NOT_FOUND } });

      // Alice logs check-in + replays same idempotency_key -> idempotent_replay: true
      const ci1 = await env.services.checkIns.createCheckIn(alice, goalId, {
        task_id: taskId,
        status: 'done',
        value_delta: 30,
        occurred_on: '2026-12-25',
        idempotency_key: '7c9e6679-7425-40de-944b-e07fc1f90ae1',
      });
      expect(ci1.idempotent_replay).toBe(false);
      expect(ci1.goal_progress.current_value).toBe(30);

      const replay = await env.services.checkIns.createCheckIn(alice, goalId, {
        task_id: taskId,
        status: 'done',
        value_delta: 30,
        occurred_on: '2026-12-25',
        idempotency_key: '7c9e6679-7425-40de-944b-e07fc1f90ae1',
      });
      expect(replay.idempotent_replay).toBe(true);
      expect(replay.goal_progress.current_value).toBe(30);

      // Reusing same idempotency_key with different value throws IDEMPOTENCY_KEY_CONFLICT
      await expect(
        env.services.checkIns.createCheckIn(alice, goalId, {
          task_id: taskId,
          status: 'done',
          value_delta: 99,
          occurred_on: '2026-12-25',
          idempotency_key: '7c9e6679-7425-40de-944b-e07fc1f90ae1',
        }),
      ).rejects.toMatchObject({ parameters: { code: ERROR_CODES.IDEMPOTENCY_KEY_CONFLICT } });

      // Simulate crash-after-insert stale cache in DB -> getGoalDetail auto-heals from check_ins
      env.sqlite.sqlite.prepare('UPDATE goals SET current_value_x100 = 0 WHERE id = ?').run(goalId);
      const detail = await env.services.goals.getGoalDetail(alice, goalId);
      expect(detail.goal.current_value).toBe(30);

      // Edit check-in -> recomputes progress to 50
      const edited = await env.services.checkIns.updateCheckIn(alice, ci1.check_in.id, {
        value_delta: 50,
      });
      expect(edited.goal_progress.current_value).toBe(50);

      // Void check-in -> recomputes progress back to 0; subsequent edit rejected with INVALID_STATE
      const voided = await env.services.checkIns.voidCheckIn(alice, ci1.check_in.id);
      expect(voided.goal_progress.current_value).toBe(0);
      await expect(
        env.services.checkIns.updateCheckIn(alice, ci1.check_in.id, { value_delta: 10 }),
      ).rejects.toMatchObject({ parameters: { code: ERROR_CODES.INVALID_STATE } });

      // Archive goal -> cascades soft-delete to tasks, blocks new check-ins
      const archived = await env.services.goals.archiveGoal(alice, goalId);
      expect(archived.status).toBe('archived');
      const todayAfterArchive = await env.services.tasks.getTodayTasks(alice, { date: '2026-12-25' });
      expect(todayAfterArchive.items).toHaveLength(0);
    } finally {
      env.sqlite.close();
    }
  });

  it('computes today tasks and stats overview in user timezone with streak breakdown', async () => {
    const env = createTestEnv('2026-12-24T20:30:00.000Z'); // 2026-12-25 01:30 Asia/Tashkent
    try {
      const user = await env.services.auth.resolveMiniAppUser({
        initData: { user: { id: 30001, first_name: 'Sardor' } },
      });

      const habitGoal = await env.services.goals.createGoal(user, {
        title: 'Har kuni til mashqi',
        goal_type: 'language',
        metric_mode: 'habit',
        metric_direction: 'increase',
        unit: 'days',
        start_value: 0,
        target_value: 30,
        start_date: '2026-12-20',
        deadline_date: '2027-01-31',
        planning_config: { days_per_week: 7 },
      });

      const taskId = habitGoal.tasks[0]!.id;
      await env.services.checkIns.createCheckIn(user, habitGoal.goal.id, {
        task_id: taskId,
        status: 'done',
        occurred_on: '2026-12-23',
        idempotency_key: '7c9e6679-7425-40de-944b-e07fc1f90b01',
      });
      await env.services.checkIns.createCheckIn(user, habitGoal.goal.id, {
        task_id: taskId,
        status: 'partial',
        occurred_on: '2026-12-24',
        idempotency_key: '7c9e6679-7425-40de-944b-e07fc1f90b02',
      });
      await env.services.checkIns.createCheckIn(user, habitGoal.goal.id, {
        task_id: taskId,
        status: 'done',
        occurred_on: '2026-12-25',
        idempotency_key: '7c9e6679-7425-40de-944b-e07fc1f90b03',
      });

      const today = await env.services.tasks.getTodayTasks(user);
      expect(today.date).toBe('2026-12-25'); // Asia/Tashkent local date!
      expect(today.summary).toEqual({ total: 1, completed: 1, remaining: 0 });

      const overview = await env.services.stats.getOverview(user, { range: '7d' });
      expect(overview.active_goals_count).toBe(1);
      expect(overview.today.completion_rate).toBe(100);
      expect(overview.streak).toEqual({
        current_days: 3,
        longest_days: 3,
        done_days: 2,
        partial_days: 1,
      });
      expect(overview.daily_series).toHaveLength(7);
    } finally {
      env.sqlite.close();
    }
  });

  it('schedules reminders deduplicated by timezone and enforces AT-MOST-ONCE on 429, 403, and timeout', async () => {
    // 2026-12-27 04:05 UTC = Sunday 09:05 Asia/Tashkent (weekday 7, within [09:00, 09:15))
    const env = createTestEnv('2026-12-27T04:05:00.000Z');
    try {
      const u1 = await env.services.auth.resolveMiniAppUser({
        initData: { user: { id: 40001, first_name: 'U1' } },
      });
      const u2 = await env.services.auth.resolveMiniAppUser({
        initData: { user: { id: 40002, first_name: 'U2' } },
      });
      const u3 = await env.services.auth.resolveMiniAppUser({
        initData: { user: { id: 40003, first_name: 'U3' } },
      });
      // User 4 in America/New_York (local time 23:05 Dec 26) -> NOT due at 09:00!
      const u4 = await env.services.auth.resolveMiniAppUser({
        initData: { user: { id: 40004, first_name: 'U4' } },
      });
      await env.services.auth.updateSettings(u4.id, { timezone: 'America/New_York' });

      const firstRun = await env.services.reminders.scheduleDueDailyDigests();
      const dupRun = await env.services.reminders.scheduleDueDailyDigests();
      expect(firstRun.scheduled).toBe(3); // u1, u2, u3 only (u4 not due!)
      expect(dupRun.scheduled).toBe(0);
      expect(dupRun.duplicates).toBe(3);

      // Deliver the 3 pending daily digests (dispatch mock outcomes deterministically by chat_id):
      // u1 (40001) -> 429 retryable; u2 (40002) -> 403 blocked; u3 (40003) -> ambiguous timeout (NO retry!)
      env.sendMessage.mockImplementation(async ({ chat_id }: { chat_id: number }) => {
        if (chat_id === 40001) {
          throw new BotApiError(429, 'Too Many Requests', { parameters: { retry_after: 30 } });
        }
        if (chat_id === 40002) {
          throw new BotApiError(403, 'Forbidden: bot was blocked by the user');
        }
        if (chat_id === 40003) {
          throw new Error('socket hang up / timeout');
        }
        return { message_id: 9001 };
      });

      const delivery = await env.services.reminders.processPendingReminders({ batchSize: 10 });
      expect(delivery).toMatchObject({
        claimed: 3,
        retried: 1,
        failed: 2,
        sent: 0,
      });

      const u1Rem = await env.services.repos.reminders.findByDedupeKey(
        `${u1.id}:daily_digest:2026-12-27:09:00`,
      );
      expect(u1Rem?.status).toBe('pending');
      expect(u1Rem?.attempt_count).toBe(1);
      expect(u1Rem?.error_code).toBe('TELEGRAM_429');

      // u2 reminders disabled automatically on 403
      const u2After = await env.services.repos.users.findById(u2.id);
      expect(u2After?.reminder_enabled).toBe(false);
      expect(u2After?.weekly_summary_enabled).toBe(false);

      // u3 timeout is failed TELEGRAM_TIMEOUT_AMBIGUOUS (NOT retried under AT-MOST-ONCE!)
      const u3Rem = await env.services.repos.reminders.findByDedupeKey(
        `${u3.id}:daily_digest:2026-12-27:09:00`,
      );
      expect(u3Rem?.status).toBe('failed');
      expect(u3Rem?.error_code).toBe('TELEGRAM_TIMEOUT_AMBIGUOUS');

      // Weekly summary due on Sunday 09:05 Asia/Tashkent -> only u1 and u3 enabled now (u2 disabled by 403!)
      const weeklyRun = await env.services.reminders.scheduleDueWeeklySummaries();
      expect(weeklyRun.scheduled).toBe(2);

      // Advance clock past 30s retry_after -> u1 daily retry + u1 & u3 weekly summaries all succeed!
      env.setTime('2026-12-27T04:06:00.000Z');
      env.sendMessage.mockResolvedValue({ message_id: 9001 });
      const secondDelivery = await env.services.reminders.processPendingReminders({ batchSize: 10 });
      expect(secondDelivery.sent).toBe(3);
      expect(secondDelivery.skipped).toBe(0);

      const u1Sent = await env.services.repos.reminders.findById(u1Rem!.id);
      expect(u1Sent?.status).toBe('sent');
      expect(u1Sent?.telegram_message_id).toBe(9001);
      expect(isEndpointError(new Error('not endpoint'))).toBe(false);
    } finally {
      env.sqlite.close();
    }
  });
});
