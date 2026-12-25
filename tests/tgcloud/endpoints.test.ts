import { readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  classifyTelegramError,
  createClockAdapter,
  createTgCloudDbAdapter,
} from '../../tgcloud/lib/adapters/index.js';
import { ERROR_CODES } from '../../tgcloud/lib/constants.js';
import {
  ENDPOINT_NAMES,
  endpointDefinitions,
} from '../../tgcloud/lib/endpoints/definitions.js';
import { createEndpointRunner } from '../../tgcloud/lib/entrypoint-runtime.js';
import { EndpointError } from './helpers/tgcloud-sdk-harness.js';
import { createSqliteTestDbAdapter } from './helpers/sqlite-db-adapter.js';

const ENDPOINTS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../tgcloud/endpoints');

function createEnv() {
  const sqlite = createSqliteTestDbAdapter();
  const overrides = {
    db: createTgCloudDbAdapter(sqlite),
    botApi: {
      sendMessage: vi.fn().mockResolvedValue({ message_id: 1 }),
      answerCallbackQuery: vi.fn(),
      classifyError: classifyTelegramError,
    },
    taskQueue: { enqueue: vi.fn(), enqueuedCount: 0 },
    clock: createClockAdapter(() => new Date('2026-12-25T05:00:00.000Z')),
  };
  const call = (name: keyof typeof endpointDefinitions, input: unknown, tgUser: unknown) =>
    createEndpointRunner(endpointDefinitions[name], overrides)(input as object, {
      initData: { user: tgUser },
    });
  return { sqlite, call };
}

const ALICE = { id: 70001, first_name: 'Alice' };
const BOB = { id: 70002, first_name: 'Bob' };

describe('tgcloud/endpoints — Mini App API (thin, auth only via ctx.initData.user)', () => {
  it('ships one flat module per endpoint with a default function export', async () => {
    const files = readdirSync(ENDPOINTS_DIR)
      .filter((f) => f.endsWith('.js'))
      .map((f) => f.replace(/\.js$/, ''))
      .sort();
    expect(files).toEqual([...ENDPOINT_NAMES].sort());
    for (const name of files) {
      expect(name).toMatch(/^[A-Za-z_][A-Za-z0-9_]*$/);
      const mod = await import(`../../tgcloud/endpoints/${name}.js`);
      expect(typeof mod.default).toBe('function');
    }
  });

  it('rejects missing/invalid initData and non-object bodies with standard errors', async () => {
    const env = createEnv();
    try {
      const noAuth = createEndpointRunner(endpointDefinitions.getProfile, {
        db: createTgCloudDbAdapter(env.sqlite),
      });
      await expect(noAuth({}, {})).rejects.toMatchObject({
        parameters: { code: ERROR_CODES.FORBIDDEN },
      });
      await expect(env.call('getProfile', {}, { id: -5, first_name: 'x' })).rejects.toMatchObject({
        parameters: { code: ERROR_CODES.FORBIDDEN },
      });
      await expect(env.call('getProfile', [], ALICE)).rejects.toMatchObject({
        parameters: { code: ERROR_CODES.VALIDATION_ERROR },
      });
      // Strict validation: unknown keys (e.g. spoofed user_id) are rejected
      await expect(
        env.call('updateSettings', { user_id: 'spoof', timezone: 'UTC' }, ALICE),
      ).rejects.toMatchObject({ parameters: { code: ERROR_CODES.VALIDATION_ERROR } });
    } finally {
      env.sqlite.close();
    }
  });

  it('runs full goal → task → check-in → stats flow and blocks cross-user access', async () => {
    const env = createEnv();
    try {
      const profile = await env.call('getProfile', {}, ALICE);
      expect(profile.user.telegram_id).toBe(70001);

      const settings = await env.call('updateSettings', { reminder_time_local: '07:30' }, ALICE);
      expect(settings.user.reminder_time_local).toBe('07:30');

      const created = await env.call(
        'createGoal',
        {
          title: 'Kitob',
          goal_type: 'reading',
          metric_mode: 'cumulative',
          metric_direction: 'increase',
          unit: 'pages',
          start_value: 0,
          target_value: 300,
          start_date: '2026-12-25',
          deadline_date: '2027-01-25',
        },
        ALICE,
      );
      const goalId = created.goal.id as string;
      const taskId = created.tasks[0].id as string;

      expect((await env.call('listGoals', {}, ALICE)).items).toHaveLength(1);
      expect((await env.call('getGoal', { goal_id: goalId }, ALICE)).goal.id).toBe(goalId);

      const updated = await env.call('updateGoal', { goal_id: goalId, title: 'Yangi nom' }, ALICE);
      expect(updated.goal.title).toBe('Yangi nom');

      const ms = await env.call('createMilestone', { goal_id: goalId, title: 'Bob 1' }, ALICE);
      await env.call(
        'updateMilestone',
        { milestone_id: ms.milestone.id, status: 'in_progress' },
        ALICE,
      );
      await env.call('deleteMilestone', { milestone_id: ms.milestone.id }, ALICE);

      const extraTask = await env.call(
        'createTask',
        {
          goal_id: goalId,
          title: 'Qo‘shimcha',
          recurrence_type: 'daily',
          progress_mode: 'cumulative',
        },
        ALICE,
      );
      await env.call('updateTask', { task_id: extraTask.task.id, title: 'Qo‘sh. 2' }, ALICE);
      await env.call('deleteTask', { task_id: extraTask.task.id }, ALICE);

      const today = await env.call('getTodayTasks', {}, ALICE);
      expect(today.date).toBe('2026-12-25');

      const key = '7c9e6679-7425-40de-944b-e07fc1f90af1';
      const ci = await env.call(
        'createCheckIn',
        { goal_id: goalId, task_id: taskId, status: 'done', value_delta: 25, occurred_on: '2026-12-25', idempotency_key: key },
        ALICE,
      );
      expect(ci.goal_progress.current_value).toBe(25);
      const replay = await env.call(
        'createCheckIn',
        { goal_id: goalId, task_id: taskId, status: 'done', value_delta: 25, occurred_on: '2026-12-25', idempotency_key: key },
        ALICE,
      );
      expect(replay.idempotent_replay).toBe(true);

      const edited = await env.call(
        'updateCheckIn',
        { check_in_id: ci.check_in.id, value_delta: 40 },
        ALICE,
      );
      expect(edited.goal_progress.current_value).toBe(40);

      const stats = await env.call('getStats', { range: '7d' }, ALICE);
      expect(stats.active_goals_count).toBe(1);

      // Bob (IDOR) — every endpoint touching Alice's resources returns NOT_FOUND
      const notFound = { parameters: { code: ERROR_CODES.NOT_FOUND } };
      await expect(env.call('getGoal', { goal_id: goalId }, BOB)).rejects.toMatchObject(notFound);
      await expect(
        env.call('updateGoal', { goal_id: goalId, title: 'x' }, BOB),
      ).rejects.toMatchObject(notFound);
      await expect(env.call('deleteGoal', { goal_id: goalId }, BOB)).rejects.toMatchObject(notFound);
      await expect(
        env.call('createMilestone', { goal_id: goalId, title: 'x' }, BOB),
      ).rejects.toMatchObject(notFound);
      await expect(
        env.call('updateTask', { task_id: taskId, title: 'x' }, BOB),
      ).rejects.toMatchObject(notFound);
      await expect(env.call('deleteTask', { task_id: taskId }, BOB)).rejects.toMatchObject(notFound);
      await expect(
        env.call('updateCheckIn', { check_in_id: ci.check_in.id, value_delta: 1 }, BOB),
      ).rejects.toMatchObject(notFound);
      await expect(
        env.call('voidCheckIn', { check_in_id: ci.check_in.id }, BOB),
      ).rejects.toMatchObject(notFound);

      // Malformed ids -> validation error, not crash
      await expect(env.call('getGoal', { goal_id: 'nope' }, ALICE))
        .rejects.toBeInstanceOf(EndpointError);
      await expect(env.call('getGoal', { goal_id: 'nope' }, ALICE)).rejects.toMatchObject({
        parameters: { code: ERROR_CODES.VALIDATION_ERROR },
      });

      const voided = await env.call('voidCheckIn', { check_in_id: ci.check_in.id }, ALICE);
      expect(voided.goal_progress.current_value).toBe(0);
      const archived = await env.call('deleteGoal', { goal_id: goalId }, ALICE);
      expect(archived.status).toBe('archived');
    } finally {
      env.sqlite.close();
    }
  });
});
