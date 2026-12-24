import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  classifyTelegramError,
  createClockAdapter,
  createTgCloudDbAdapter,
} from '../../tgcloud/lib/adapters/index.js';
import { createTaskRunner } from '../../tgcloud/lib/entrypoint-runtime.js';
import { createServices } from '../../tgcloud/lib/services/index.js';
import {
  MAX_WORKER_CHAIN,
  TASK_NAMES,
  taskDefinitions,
} from '../../tgcloud/lib/tasks/definitions.js';
import { createSqliteTestDbAdapter } from './helpers/sqlite-db-adapter.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function createEnv(iso = '2026-12-27T04:05:00.000Z') {
  const sqlite = createSqliteTestDbAdapter();
  const sendMessage = vi.fn().mockResolvedValue({ message_id: 321 });
  const enqueue = vi.fn().mockResolvedValue(undefined);
  const overrides = {
    db: createTgCloudDbAdapter(sqlite),
    botApi: { sendMessage, answerCallbackQuery: vi.fn(), classifyError: classifyTelegramError },
    taskQueue: { enqueue, enqueuedCount: 0 },
    clock: createClockAdapter(() => new Date(iso)),
  };
  const services = createServices(overrides);
  const run = (name: keyof typeof taskDefinitions, input: object = {}) =>
    createTaskRunner(taskDefinitions[name], overrides)(input, { task: { name } });
  return { sqlite, sendMessage, enqueue, services, run };
}

async function addUsers(services: ReturnType<typeof createServices>, count: number, base = 80000) {
  for (let i = 0; i < count; i += 1) {
    await services.auth.resolveMiniAppUser({
      initData: { user: { id: base + i, first_name: `U${i}` } },
    });
  }
}

describe('tgcloud/tasks — reminder dispatcher & worker (at-most-once, self-continuing)', () => {
  it('ships flat task modules and a real cron schedule matching deployed task names', () => {
    expect([...TASK_NAMES].sort()).toEqual(['reminderDispatcher', 'reminderWorker']);
    const cfg = readFileSync(resolve(ROOT, 'tgcloud.jsonc'), 'utf8');
    expect(cfg).toContain('"task": "reminderDispatcher"');
    expect(cfg).toContain('"cron": "*/5 * * * *"');
    for (const name of TASK_NAMES) {
      expect(readFileSync(resolve(ROOT, `tgcloud/tasks/${name}.js`), 'utf8')).toContain(
        'export default createTaskRunner',
      );
    }
  });

  it('dispatcher schedules due digests once (deduplicated) and enqueues the worker', async () => {
    const env = createEnv(); // Sunday 09:05 Asia/Tashkent
    try {
      await addUsers(env.services, 3);
      const first = await env.run('reminderDispatcher');
      expect(first.daily.scheduled).toBe(3);
      expect(first.weekly.scheduled).toBe(3);
      expect(env.enqueue).toHaveBeenCalledWith('reminderWorker', { chain: 0 });

      const second = await env.run('reminderDispatcher');
      expect(second.daily.scheduled).toBe(0);
      expect(second.daily.duplicates).toBe(3);
      expect(second.weekly.scheduled).toBe(0);
    } finally {
      env.sqlite.close();
    }
  });

  it('worker sends pending reminders, never double-sends, and chains only when work remains', async () => {
    const env = createEnv();
    try {
      await addUsers(env.services, 3);
      await env.run('reminderDispatcher');

      const done = await env.run('reminderWorker', { chain: 0 });
      expect(done.sent).toBe(6);
      expect(done.continued).toBe(false);
      expect(env.sendMessage).toHaveBeenCalledTimes(6);

      env.enqueue.mockClear();
      const again = await env.run('reminderWorker', { chain: 0 });
      expect(again.claimed).toBe(0);
      expect(env.sendMessage).toHaveBeenCalledTimes(6);
      expect(env.enqueue).not.toHaveBeenCalled();
    } finally {
      env.sqlite.close();
    }
  });

  it('worker self-enqueues with delay for large backlogs and stops at the chain cap', async () => {
    const env = createEnv();
    try {
      await addUsers(env.services, 12);
      await env.run('reminderDispatcher'); // 24 pending (12 daily + 12 weekly)
      env.enqueue.mockClear();

      const first = await env.run('reminderWorker', { chain: 0 });
      expect(first.claimed).toBe(10);
      expect(first.continued).toBe(true);
      expect(env.enqueue).toHaveBeenCalledWith('reminderWorker', { chain: 1 }, { delay: 1 });

      env.enqueue.mockClear();
      const capped = await env.run('reminderWorker', { chain: MAX_WORKER_CHAIN - 1 });
      expect(capped.claimed).toBe(10);
      expect(capped.continued).toBe(false);
      expect(env.enqueue).not.toHaveBeenCalled();
    } finally {
      env.sqlite.close();
    }
  });
});
