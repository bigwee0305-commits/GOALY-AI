import type { GetProfileResponse } from '../api/contracts.js';
import { API_MODE } from '../api/client.js';
import { api } from '../api/index.js';
import type { ApiMode } from '../api/client.js';
import {
  createEndpointClientError,
  normalizeEndpointError,
  type EndpointClientError,
} from '../api/errors.js';
import {
  getTelegramWebApp,
  isTelegramInitDataAvailable,
  isTelegramServerlessAvailable,
  readTelegramRuntimeSnapshot,
  type TelegramRuntimeSnapshot,
  type TelegramWebAppSurface,
} from './telegram-runtime.js';

export type SessionStatus = 'initializing' | 'ready' | 'unavailable' | 'error';

export interface SessionState {
  mode: ApiMode;
  status: SessionStatus;
  profile?: GetProfileResponse['user'];
  error?: EndpointClientError;
  telegram?: TelegramRuntimeSnapshot;
}

export interface SessionBootstrap {
  getSnapshot: () => SessionState;
  subscribe: (listener: () => void) => () => void;
  start: () => Promise<void>;
  retry: () => Promise<void>;
  updateProfile: (profile: GetProfileResponse['user']) => void;
}

export interface CreateSessionBootstrapOptions {
  mode: ApiMode;
  loadProfile?: () => Promise<GetProfileResponse>;
  getWebApp?: () => TelegramWebAppSurface | undefined;
}

export function createSessionBootstrap({
  mode,
  loadProfile = api.getProfile,
  getWebApp = getTelegramWebApp,
}: CreateSessionBootstrapOptions): SessionBootstrap {
  let state: SessionState = { mode, status: 'initializing' };
  let requestId = 0;
  let inFlight: Promise<void> | undefined;
  const listeners = new Set<() => void>();

  const publish = (next: SessionState) => {
    state = next;
    for (const listener of [...listeners]) listener();
  };

  const run = (): Promise<void> => {
    const currentRequestId = ++requestId;
    publish({ mode, status: 'initializing' });

    const task = (async () => {
      let telegram: TelegramRuntimeSnapshot | undefined;
      try {
        if (mode === 'telegram' || mode === 'http') {
          const webApp = getWebApp();
          const available =
            mode === 'telegram'
              ? isTelegramServerlessAvailable(webApp)
              : isTelegramInitDataAvailable(webApp);
          if (!available) {
            if (currentRequestId === requestId) {
              publish({
                mode,
                status: 'unavailable',
                error: createEndpointClientError(
                  'platform',
                  'Telegram Mini App muhiti topilmadi. Ilovani Telegram ichida oching.',
                  { type: 'TELEGRAM_SDK_UNAVAILABLE' },
                ),
              });
            }
            return;
          }

          webApp?.ready?.();
          webApp?.expand?.();
          telegram = readTelegramRuntimeSnapshot(webApp);
        }

        const response = await loadProfile();
        if (currentRequestId === requestId) {
          publish({ mode, status: 'ready', profile: response.user, ...(telegram ? { telegram } : {}) });
        }
      } catch (error) {
        if (currentRequestId === requestId) {
          publish({ mode, status: 'error', error: normalizeEndpointError(error), ...(telegram ? { telegram } : {}) });
        }
      }
    })().finally(() => {
      if (inFlight === task) inFlight = undefined;
    });

    inFlight = task;
    return task;
  };

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start() {
      if (state.status === 'ready') return Promise.resolve();
      if (inFlight) return inFlight;
      return run();
    },
    retry() {
      return run();
    },
    updateProfile(profile) {
      if (state.status === 'ready') publish({ ...state, profile, error: undefined });
    },
  };
}

export function createDefaultSessionBootstrap(): SessionBootstrap {
  return createSessionBootstrap({ mode: API_MODE });
}
