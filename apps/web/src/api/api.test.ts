import { describe, expect, it, vi } from 'vitest';
import { createApiClient, resolveApiMode } from './client.js';
import { createMockAdapter } from './mock-adapter.js';
import { createTelegramAdapter, type TelegramEndpointErrorShape } from './telegram-adapter.js';
import { getUserFacingErrorMessage } from './errors.js';

describe('Telegram endpoint adapter', () => {
  it('maps platform and service codes to Uzbek messages without leaking unknown SDK text', () => {
    expect(getUserFacingErrorMessage({ kind: 'platform', type: 'TELEGRAM_SDK_UNAVAILABLE', message: 'SDK missing' }, 'Fallback'))
      .toContain('Telegram Mini App API topilmadi');
    expect(getUserFacingErrorMessage({ kind: 'endpoint', code: 'FORBIDDEN', message: 'Forbidden' }, 'Fallback'))
      .toBe('Bu amalni bajarishga ruxsat yo‘q.');
    expect(getUserFacingErrorMessage({ kind: 'unknown', message: 'private runtime text' }, 'Qayta urinib ko‘ring.'))
      .toBe('Qayta urinib ko‘ring.');
  });

  it('resolves callback success values', async () => {
    const adapter = createTelegramAdapter(() => ({
      call: (_name, _input, callback) => callback(null, { user: { first_name: 'Synthetic' } }),
    }));

    await expect(adapter.call('getProfile', {})).resolves.toEqual({
      user: { first_name: 'Synthetic' },
    });
  });

  it('normalizes callback errors and application codes', async () => {
    const callbackError: TelegramEndpointErrorShape = {
      message: 'Invalid input',
      type: 'ENDPOINT_ERROR',
      parameters: {
        code: 'VALIDATION_ERROR',
        details: [{ field: 'range', message: 'Unsupported range' }],
      },
    };
    const adapter = createTelegramAdapter(() => ({
      call: (_name, _input, callback) => callback(callbackError),
    }));

    await expect(adapter.call('getStats', { range: '30d' })).rejects.toMatchObject({
      kind: 'endpoint',
      type: 'ENDPOINT_ERROR',
      code: 'VALIDATION_ERROR',
      message: 'Invalid input',
      details: [{ field: 'range', message: 'Unsupported range' }],
    });
  });

  it('returns a clear platform error when the SDK global is unavailable', async () => {
    const adapter = createTelegramAdapter(() => undefined);

    await expect(adapter.call('getProfile', {})).rejects.toMatchObject({
      kind: 'platform',
      type: 'TELEGRAM_SDK_UNAVAILABLE',
    });
  });

  it('does not surface arbitrary synchronous exception messages', async () => {
    const adapter = createTelegramAdapter(() => ({
      call: () => {
        throw new Error('private runtime detail');
      },
    }));

    await expect(adapter.call('getProfile', {})).rejects.toMatchObject({
      kind: 'unknown',
      message: 'The request could not be completed.',
    });
  });
});

describe('explicit mock adapter', () => {
  it('returns the synthetic profile', async () => {
    await expect(createMockAdapter().call('getProfile', {})).resolves.toMatchObject({
      user: { first_name: 'Demo User', username: 'goaly_demo' },
    });
  });

  it('updates supported demo settings in adapter-local memory', async () => {
    const adapter = createMockAdapter();
    const updated = await adapter.call('updateSettings', {
      language_code: 'uz', timezone: 'Asia/Samarkand', reminder_enabled: false,
      reminder_time_local: '08:15', weekly_summary_enabled: false, weekly_summary_weekday: 2,
    });
    expect(updated.user).toMatchObject({
      language_code: 'uz', timezone: 'Asia/Samarkand', reminder_enabled: false,
      reminder_time_local: '08:15', weekly_summary_enabled: false, weekly_summary_weekday: 2,
    });
    await expect(adapter.call('getProfile', {})).resolves.toMatchObject({ user: updated.user });
  });

  it('returns normalized configured settings update errors', async () => {
    await expect(createMockAdapter({ failEndpoint: 'updateSettings' }).call('updateSettings', {
      reminder_enabled: false,
    })).rejects.toMatchObject({ kind: 'endpoint', code: 'MOCK_ERROR' });
  });

  it('returns synthetic goals', async () => {
    const result = await createMockAdapter().call('listGoals', { limit: 20 });
    expect(result.items[0]).toMatchObject({ title: 'Read 12 books', active_task_count: 1 });
  });

  it('creates, reads, updates, and deletes goals in adapter-local demo memory', async () => {
    const adapter = createMockAdapter();
    const created = await adapter.call('createGoal', {
      title: 'Demo goal', goal_type: 'reading', metric_mode: 'cumulative', metric_direction: 'increase',
      unit: 'kitob', start_value: 0, target_value: 8, start_date: '2026-01-01', deadline_date: '2026-12-31',
      auto_plan: false,
    });
    expect(created.goal.title).toBe('Demo goal');
    expect((await adapter.call('listGoals', { limit: 20 })).items[0]?.id).toBe(created.goal.id);
    await expect(adapter.call('getGoal', { goal_id: created.goal.id })).resolves.toMatchObject({
      goal: { title: 'Demo goal' }, milestones: [],
    });
    await adapter.call('updateGoal', { goal_id: created.goal.id, title: 'Updated demo goal' });
    expect((await adapter.call('listGoals', { limit: 20 })).items[0]?.title).toBe('Updated demo goal');
    await adapter.call('deleteGoal', { goal_id: created.goal.id });
    expect((await adapter.call('listGoals', { limit: 20 })).items.some((goal) => goal.id === created.goal.id)).toBe(false);
  });

  it('returns details for the seeded demo goal and its milestone', async () => {
    const result = await createMockAdapter().call('getGoal', { goal_id: '00000000-0000-4000-8000-000000000101' });
    expect(result.milestones[0]).toMatchObject({ title: 'Birinchi 5 ta kitob', status: 'pending' });
  });

  it('returns normalized mock errors for goal mutation failures', async () => {
    await expect(createMockAdapter({ failEndpoint: 'createGoal' }).call('createGoal', {
      title: 'Demo goal', goal_type: 'reading', metric_mode: 'cumulative', metric_direction: 'increase',
      unit: 'kitob', start_value: 0, target_value: 8, start_date: '2026-01-01', deadline_date: '2026-12-31',
    })).rejects.toMatchObject({ kind: 'endpoint', code: 'MOCK_ERROR' });
  });

  it('returns synthetic today tasks', async () => {
    const result = await createMockAdapter().call('getTodayTasks', {});
    expect(result.items[0]).toMatchObject({ title: 'Read 20 pages', goal_title: 'Read 12 books' });
  });

  it('submits a task check-in and refreshes deterministic today progress', async () => {
    const adapter = createMockAdapter();
    const result = await adapter.call('createCheckIn', {
      goal_id: '00000000-0000-4000-8000-000000000101',
      task_id: '00000000-0000-4000-8000-000000000201',
      status: 'done', value_delta: 20, recorded_value: null, note: null,
      occurred_on: '2026-12-24', idempotency_key: '00000000-0000-4000-8000-000000000301',
    });
    expect(result.check_in).toMatchObject({ status: 'done', value_delta: 20, entry_type: 'cumulative' });
    await expect(adapter.call('createCheckIn', {
      goal_id: '00000000-0000-4000-8000-000000000101', task_id: '00000000-0000-4000-8000-000000000201',
      status: 'done', value_delta: 20, recorded_value: null, note: null, occurred_on: '2026-12-24',
      idempotency_key: '00000000-0000-4000-8000-000000000301',
    })).resolves.toMatchObject({ idempotent_replay: true, check_in: { id: result.check_in.id } });
    await expect(adapter.call('getTodayTasks', {})).resolves.toMatchObject({
      summary: { total: 1, completed: 1, remaining: 0 },
      items: [{ today_total_delta: 20, today_check_ins: [{ id: result.check_in.id }] }],
    });
  });

  it('returns configured task and check-in API errors', async () => {
    await expect(createMockAdapter({ failEndpoint: 'getTodayTasks' }).call('getTodayTasks', {}))
      .rejects.toMatchObject({ kind: 'endpoint', code: 'MOCK_ERROR' });
    await expect(createMockAdapter({ failEndpoint: 'createCheckIn' }).call('createCheckIn', {
      goal_id: '00000000-0000-4000-8000-000000000101', task_id: null, status: 'done',
      value_delta: null, recorded_value: null, note: null, occurred_on: '2026-12-24',
      idempotency_key: '00000000-0000-4000-8000-000000000301',
    })).rejects.toMatchObject({ kind: 'endpoint', code: 'MOCK_ERROR' });
  });

  it('returns synthetic stats', async () => {
    const result = await createMockAdapter().call('getStats', { range: '30d' });
    expect(result).toMatchObject({
      active_goals_count: 1,
      today: { total: 1, completion_rate: 0 },
      streak: { current_days: 3, longest_days: 5 },
    });
  });

  it('returns deterministic statistics series matching supported periods', async () => {
    const adapter = createMockAdapter();
    for (const [range, expectedDays] of [['7d', 7], ['30d', 30], ['90d', 90]] as const) {
      const first = await adapter.call('getStats', { range });
      const second = await adapter.call('getStats', { range });
      expect(first.daily_series).toHaveLength(expectedDays);
      expect(first).toEqual(second);
      expect(first.daily_series.at(-1)?.date).toBe('2026-12-24');
    }
    const sevenDays = (await adapter.call('getStats', { range: '7d' })).daily_series;
    const thirtyDays = (await adapter.call('getStats', { range: '30d' })).daily_series;
    expect(thirtyDays.slice(-7)).toEqual(sevenDays);
  });

  it('returns a predictable configured error', async () => {
    await expect(
      createMockAdapter({ failEndpoint: 'getStats' }).call('getStats', { range: '30d' }),
    ).rejects.toMatchObject({ kind: 'endpoint', code: 'MOCK_ERROR' });
  });

  it('rejects unknown endpoint names', async () => {
    await expect(
      createMockAdapter().call('__unknown' as 'getProfile', {}),
    ).rejects.toMatchObject({ kind: 'unknown', message: 'Unknown mock endpoint: __unknown.' });
  });
});

describe('adapter selection', () => {
  it('selects mock locally and Telegram in production by default', () => {
    expect(resolveApiMode({ isProduction: false })).toBe('mock');
    expect(resolveApiMode({ isProduction: true })).toBe('telegram');
    expect(resolveApiMode({ mode: 'mock', isProduction: false })).toBe('mock');
    expect(resolveApiMode({ mode: 'demo', isProduction: false })).toBe('demo');
    expect(resolveApiMode({ mode: 'telegram', isProduction: false })).toBe('telegram');
    expect(resolveApiMode({ mode: 'demo', isProduction: true })).toBe('demo');
  });

  it('keeps the default production mode on Telegram and rejects implicit local mock in production', () => {
    expect(() => resolveApiMode({ mode: 'mock', isProduction: true })).toThrow(
      'Production builds cannot use VITE_GOALY_API_MODE=mock.',
    );
  });

  it('isolates explicit demo mode from Telegram and does not fall back from Telegram', async () => {
    const getTelegramServerless = vi.fn(() => undefined);
    const demoClient = createApiClient({ mode: 'demo', getTelegramServerless });
    await expect(demoClient.call('getProfile', {})).resolves.toMatchObject({
      user: { first_name: 'Demo User' },
    });
    expect(getTelegramServerless).not.toHaveBeenCalled();

    const client = createApiClient({ mode: 'telegram', getTelegramServerless: () => undefined });
    await expect(client.call('getProfile', {})).rejects.toMatchObject({
      kind: 'platform',
      type: 'TELEGRAM_SDK_UNAVAILABLE',
    });
  });
});
