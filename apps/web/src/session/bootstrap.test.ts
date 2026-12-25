import { describe, expect, it, vi } from 'vitest';
import type { GetProfileResponse } from '../api/contracts.js';
import { api } from '../api/index.js';
import { createEndpointClientError } from '../api/errors.js';
import { createSessionBootstrap } from './bootstrap.js';
import {
  hapticImpact,
  hapticNotification,
  hapticSelection,
  type TelegramWebAppSurface,
} from './telegram-runtime.js';

function profile(first_name: string): GetProfileResponse {
  return {
    user: {
      id: '00000000-0000-4000-8000-000000000001',
      telegram_id: 900000001,
      first_name,
      username: null,
      language_code: 'uz',
      timezone: 'Asia/Tashkent',
      reminder_enabled: true,
      reminder_time_local: '09:00',
      weekly_summary_enabled: true,
      weekly_summary_weekday: 7,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    },
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('session bootstrap', () => {
  it('loads a synthetic profile through the configured API client in mock mode', async () => {
    const bootstrap = createSessionBootstrap({ mode: 'mock', loadProfile: api.getProfile });
    await bootstrap.start();

    expect(bootstrap.getSnapshot()).toMatchObject({
      mode: 'mock',
      status: 'ready',
      profile: { first_name: 'Demo User' },
    });
  });

  it('calls Telegram ready when available and loads the profile', async () => {
    const ready = vi.fn();
    const webApp: TelegramWebAppSurface = {
      Serverless: { call: () => undefined },
      ready,
      themeParams: { bg_color: '#101010', invalid: 4 },
      viewportHeight: 700,
      viewportStableHeight: 680,
      isExpanded: false,
    };
    const loadProfile = vi.fn().mockResolvedValue(profile('Telegram user'));
    const bootstrap = createSessionBootstrap({
      mode: 'telegram',
      getWebApp: () => webApp,
      loadProfile,
    });

    await bootstrap.start();

    expect(ready).toHaveBeenCalledOnce();
    expect(loadProfile).toHaveBeenCalledOnce();
    expect(bootstrap.getSnapshot()).toMatchObject({
      status: 'ready',
      profile: { first_name: 'Telegram user' },
      telegram: {
        themeParams: { bg_color: '#101010' },
        viewport: { height: 700, stableHeight: 680, isExpanded: false },
      },
    });
  });

  it('reports unavailable when the Telegram SDK is missing', async () => {
    const loadProfile = vi.fn();
    const bootstrap = createSessionBootstrap({
      mode: 'telegram',
      getWebApp: () => undefined,
      loadProfile,
    });

    await bootstrap.start();

    expect(bootstrap.getSnapshot()).toMatchObject({
      mode: 'telegram',
      status: 'unavailable',
      error: { kind: 'platform', type: 'TELEGRAM_SDK_UNAVAILABLE' },
    });
    expect(loadProfile).not.toHaveBeenCalled();
  });

  it('does not fall back to the mock API in Telegram mode', async () => {
    const mockProfile = vi.fn().mockResolvedValue(profile('Mock user'));
    const bootstrap = createSessionBootstrap({
      mode: 'telegram',
      getWebApp: () => ({ ready: vi.fn() }),
      loadProfile: mockProfile,
    });

    await bootstrap.start();

    expect(bootstrap.getSnapshot().status).toBe('unavailable');
    expect(mockProfile).not.toHaveBeenCalled();
  });

  it('normalizes profile loading errors', async () => {
    const bootstrap = createSessionBootstrap({
      mode: 'mock',
      loadProfile: async () => {
        throw {
          message: 'Profil topilmadi',
          type: 'ENDPOINT_ERROR',
          parameters: { code: 'NOT_FOUND', resource: 'user' },
        };
      },
    });

    await bootstrap.start();

    expect(bootstrap.getSnapshot()).toMatchObject({
      status: 'error',
      error: { kind: 'endpoint', code: 'NOT_FOUND', message: 'Profil topilmadi' },
    });
  });

  it('retries profile loading after an error', async () => {
    const loadProfile = vi
      .fn()
      .mockRejectedValueOnce(createEndpointClientError('platform', 'Vaqtinchalik xato'))
      .mockResolvedValueOnce(profile('Recovered user'));
    const bootstrap = createSessionBootstrap({ mode: 'mock', loadProfile });

    await bootstrap.start();
    expect(bootstrap.getSnapshot().status).toBe('error');
    await bootstrap.retry();

    expect(loadProfile).toHaveBeenCalledTimes(2);
    expect(bootstrap.getSnapshot()).toMatchObject({
      status: 'ready',
      profile: { first_name: 'Recovered user' },
    });
  });

  it('refreshes the ready session profile after settings are saved', async () => {
    const bootstrap = createSessionBootstrap({ mode: 'mock', loadProfile: async () => profile('Before') });
    await bootstrap.start();
    bootstrap.updateProfile(profile('After').user);
    expect(bootstrap.getSnapshot()).toMatchObject({ status: 'ready', profile: { first_name: 'After' } });
  });

  it('reads missing optional theme and viewport properties safely', async () => {
    const webApp: TelegramWebAppSurface = { Serverless: { call: () => undefined } };
    const bootstrap = createSessionBootstrap({
      mode: 'telegram',
      getWebApp: () => webApp,
      loadProfile: async () => profile('Partial'),
    });

    await bootstrap.start();

    expect(bootstrap.getSnapshot().telegram).toEqual({ themeParams: {}, viewport: {} });
  });

  it('deduplicates StrictMode starts and ignores stale and unsubscribed updates', async () => {
    const first = deferred<GetProfileResponse>();
    const second = deferred<GetProfileResponse>();
    const loadProfile = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const bootstrap = createSessionBootstrap({ mode: 'mock', loadProfile });
    let notifications = 0;
    const unsubscribe = bootstrap.subscribe(() => { notifications += 1; });

    const firstStart = bootstrap.start();
    const strictModeStart = bootstrap.start();
    expect(loadProfile).toHaveBeenCalledOnce();
    expect(firstStart).toBe(strictModeStart);

    const retry = bootstrap.retry();
    unsubscribe();
    second.resolve(profile('Current result'));
    await retry;
    first.resolve(profile('Stale result'));
    await firstStart;

    expect(bootstrap.getSnapshot()).toMatchObject({
      status: 'ready',
      profile: { first_name: 'Current result' },
    });
    expect(notifications).toBe(2);
  });

  it('bootstraps http mode when Telegram initData is present and reports unavailable without it', async () => {
    const unavailable = createSessionBootstrap({
      mode: 'http',
      getWebApp: () => ({ ready: vi.fn() }),
      loadProfile: vi.fn(),
    });
    await unavailable.start();
    expect(unavailable.getSnapshot().status).toBe('unavailable');

    const ready = vi.fn();
    const expand = vi.fn();
    const loadProfile = vi.fn().mockResolvedValue(profile('HTTP user'));
    const okBootstrap = createSessionBootstrap({
      mode: 'http',
      getWebApp: () => ({ initData: 'auth_date=1&hash=abc', ready, expand }),
      loadProfile,
    });
    await okBootstrap.start();
    expect(ready).toHaveBeenCalledOnce();
    expect(expand).toHaveBeenCalledOnce();
    expect(okBootstrap.getSnapshot()).toMatchObject({
      mode: 'http',
      status: 'ready',
      profile: { first_name: 'HTTP user' },
    });
  });

  it('safely no-ops Telegram HapticFeedback helpers outside browser/Telegram', () => {
    expect(() => hapticSelection()).not.toThrow();
    expect(() => hapticImpact('light')).not.toThrow();
    expect(() => hapticNotification('success')).not.toThrow();
  });
});
