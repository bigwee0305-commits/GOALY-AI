import type { ApiErrorResponse, ApiSuccessResponse, TelegramAuthResponse } from '@goaly/shared';
import type { EndpointInput, EndpointName, EndpointResult, EndpointTransport } from './contracts.js';
import { createEndpointClientError } from './errors.js';

export interface HttpAdapterOptions {
  baseUrl: string;
  getInitData?: () => string | undefined;
  getTimezone?: () => string | undefined;
  fetchImpl?: typeof fetch;
}

function readWindowInitData(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const raw = (window as Window & { Telegram?: { WebApp?: { initData?: unknown } } }).Telegram?.WebApp
    ?.initData;
  return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : undefined;
}

function readBrowserTimezone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('VITE_API_BASE_URL is required when VITE_GOALY_API_MODE=http.');
  }
  return trimmed;
}

function toQueryString(params: Record<string, unknown>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  }
  const encoded = search.toString();
  return encoded ? `?${encoded}` : '';
}

function routeForEndpoint<Name extends EndpointName>(
  name: Name,
  input: EndpointInput<Name>,
): { method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; path: string; body?: unknown } {
  switch (name) {
    case 'getProfile':
      return { method: 'GET', path: '/api/v1/profile' };
    case 'updateSettings':
      return { method: 'PATCH', path: '/api/v1/profile/settings', body: input };
    case 'listGoals':
      return {
        method: 'GET',
        path: `/api/v1/goals${toQueryString(input as Record<string, unknown>)}`,
      };
    case 'createGoal':
      return { method: 'POST', path: '/api/v1/goals', body: input };
    case 'getGoal': {
      const { goal_id } = input as EndpointInput<'getGoal'>;
      return { method: 'GET', path: `/api/v1/goals/${encodeURIComponent(goal_id)}` };
    }
    case 'updateGoal': {
      const { goal_id, ...patch } = input as EndpointInput<'updateGoal'>;
      return { method: 'PATCH', path: `/api/v1/goals/${encodeURIComponent(goal_id)}`, body: patch };
    }
    case 'deleteGoal': {
      const { goal_id } = input as EndpointInput<'deleteGoal'>;
      return { method: 'DELETE', path: `/api/v1/goals/${encodeURIComponent(goal_id)}` };
    }
    case 'getTodayTasks':
      return {
        method: 'GET',
        path: `/api/v1/tasks/today${toQueryString(input as Record<string, unknown>)}`,
      };
    case 'createCheckIn': {
      const { goal_id, ...payload } = input as EndpointInput<'createCheckIn'>;
      return {
        method: 'POST',
        path: `/api/v1/goals/${encodeURIComponent(goal_id)}/check-ins`,
        body: payload,
      };
    }
    case 'getStats':
      return {
        method: 'GET',
        path: `/api/v1/stats/overview${toQueryString(input as Record<string, unknown>)}`,
      };
    case 'aiGoalInterview':
      return {
        method: 'POST',
        path: '/api/v1/ai/goal-interview',
        body: input,
      };
    case 'getAiCoach':
      return {
        method: 'POST',
        path: '/api/v1/ai/coach',
        body: input,
      };
    case 'listDiaryEntries':
      return {
        method: 'GET',
        path: `/api/v1/diary${toQueryString(input as Record<string, unknown>)}`,
      };
    case 'upsertDiaryEntry':
      return {
        method: 'PUT',
        path: '/api/v1/diary',
        body: input,
      };
    case 'deleteDiaryEntry': {
      const { entry_id } = input as EndpointInput<'deleteDiaryEntry'>;
      return {
        method: 'DELETE',
        path: `/api/v1/diary/${encodeURIComponent(entry_id)}`,
      };
    }
    case 'setDiaryPin':
      return { method: 'POST', path: '/api/v1/diary/pin', body: input };
    case 'verifyDiaryPin':
      return { method: 'POST', path: '/api/v1/diary/pin/verify', body: input };
    case 'removeDiaryPin':
      return { method: 'POST', path: '/api/v1/diary/pin/remove', body: input };
    case 'getGrowthSummary':
      return { method: 'GET', path: '/api/v1/growth/summary' };
    case 'claimReferral':
      return { method: 'POST', path: '/api/v1/growth/claim-referral', body: input };
    case 'listChallenges':
      return { method: 'GET', path: '/api/v1/challenges' };
    case 'createChallenge':
      return { method: 'POST', path: '/api/v1/challenges', body: input };
    case 'joinChallenge':
      return { method: 'POST', path: '/api/v1/challenges/join', body: input };
    case 'checkInChallenge': {
      const { challenge_id } = input as EndpointInput<'checkInChallenge'>;
      return {
        method: 'POST',
        path: `/api/v1/challenges/${encodeURIComponent(challenge_id)}/check-in`,
      };
    }
    case 'nudgeChallenge': {
      const { challenge_id, ...payload } = input as EndpointInput<'nudgeChallenge'>;
      return {
        method: 'POST',
        path: `/api/v1/challenges/${encodeURIComponent(challenge_id)}/nudge`,
        body: payload,
      };
    }
    case 'leaveChallenge': {
      const { challenge_id } = input as EndpointInput<'leaveChallenge'>;
      return {
        method: 'DELETE',
        path: `/api/v1/challenges/${encodeURIComponent(challenge_id)}`,
      };
    }
    case 'getBillingPlans':
      return { method: 'GET', path: '/api/v1/billing/plans' };
    case 'createStarsInvoice':
      return { method: 'POST', path: '/api/v1/billing/stars-invoice', body: input };
  }
}

export function createHttpAdapter(options: HttpAdapterOptions): EndpointTransport {
  const baseUrl = normalizeBaseUrl(options.baseUrl);
  const getInitData = options.getInitData ?? readWindowInitData;
  const getTimezone = options.getTimezone ?? readBrowserTimezone;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;

  let cachedToken: string | null = null;
  let expiresAtMs = 0;
  let authInFlight: Promise<string> | null = null;

  async function parseResponse<T>(response: Response): Promise<T> {
    let payload: ApiSuccessResponse<T> | ApiErrorResponse;
    try {
      payload = (await response.json()) as ApiSuccessResponse<T> | ApiErrorResponse;
    } catch {
      throw createEndpointClientError('platform', `Serverdan noto‘g‘ri javob keldi (HTTP ${response.status}).`, {
        code: 'INTERNAL_ERROR',
      });
    }

    if (!response.ok || payload.ok !== true) {
      const err = payload.ok === false ? payload.error : undefined;
      const code = err?.code ?? (response.status === 401 ? 'UNAUTHORIZED' : 'INTERNAL_ERROR');
      const kind = response.status === 401 || response.status === 403 ? 'auth' : 'endpoint';
      throw createEndpointClientError(kind, err?.message ?? 'So‘rov bajarilmadi.', {
        type: 'ENDPOINT_ERROR',
        code,
        parameters: {
          code,
          ...(err?.details ? { details: err.details } : {}),
        },
      });
    }

    return payload.data;
  }

  async function authenticate(): Promise<string> {
    if (cachedToken && Date.now() + 30_000 < expiresAtMs) {
      return cachedToken;
    }
    if (authInFlight) return authInFlight;

    authInFlight = (async () => {
      const initData = getInitData();
      if (!initData) {
        throw createEndpointClientError(
          'platform',
          'Telegram Mini App sessiyasi (initData) topilmadi. Ilovani Telegram ichida oching.',
          { type: 'TELEGRAM_SDK_UNAVAILABLE' },
        );
      }

      const timezone = getTimezone();
      let response: Response;
      try {
        response = await fetchImpl(`${baseUrl}/api/v1/auth/telegram`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            init_data: initData,
            ...(timezone ? { timezone } : {}),
          }),
        });
      } catch {
        throw createEndpointClientError('platform', 'Server bilan aloqa o‘rnatib bo‘lmadi.', {
          code: 'INTERNAL_ERROR',
        });
      }

      const data = await parseResponse<TelegramAuthResponse>(response);
      cachedToken = data.token;
      const parsedExp = Date.parse(data.expires_at);
      expiresAtMs = Number.isFinite(parsedExp) ? parsedExp : Date.now() + 11 * 3600 * 1000;
      return data.token;
    })().finally(() => {
      authInFlight = null;
    });

    return authInFlight;
  }

  async function executeRequest<Name extends EndpointName>(
    name: Name,
    input: EndpointInput<Name>,
    retryOnUnauthorized: boolean,
  ): Promise<EndpointResult<Name>> {
    const token = await authenticate();
    const route = routeForEndpoint(name, input);

    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}${route.path}`, {
        method: route.method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(route.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(route.body !== undefined ? { body: JSON.stringify(route.body) } : {}),
      });
    } catch {
      throw createEndpointClientError('platform', 'Server bilan aloqa o‘rnatib bo‘lmadi.', {
        code: 'INTERNAL_ERROR',
      });
    }

    if (response.status === 401 && retryOnUnauthorized) {
      cachedToken = null;
      expiresAtMs = 0;
      return executeRequest(name, input, false);
    }

    return parseResponse<EndpointResult<Name>>(response);
  }

  return {
    call<Name extends EndpointName>(
      name: Name,
      input: EndpointInput<Name>,
    ): Promise<EndpointResult<Name>> {
      return executeRequest(name, input, true);
    },
  };
}
