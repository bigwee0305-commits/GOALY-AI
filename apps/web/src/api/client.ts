import type { EndpointInput, EndpointName, EndpointResult, EndpointTransport } from './contracts.js';
import { createHttpAdapter, type HttpAdapterOptions } from './http-adapter.js';
import { createMockAdapter, type MockAdapterOptions } from './mock-adapter.js';
import { createTelegramAdapter, type TelegramServerlessSurface } from './telegram-adapter.js';

export type ApiMode = 'mock' | 'demo' | 'telegram' | 'http';

export function isDemoMode(mode: ApiMode): boolean {
  return mode === 'mock' || mode === 'demo';
}

export interface ApiEnvironment {
  mode?: string;
  isProduction: boolean;
  apiBaseUrl?: string;
}

export function resolveApiMode(environment: ApiEnvironment): ApiMode {
  const configuredMode = environment.mode;
  const mode =
    configuredMode ??
    (environment.apiBaseUrl ? 'http' : environment.isProduction ? 'telegram' : 'mock');

  if (mode !== 'mock' && mode !== 'demo' && mode !== 'telegram' && mode !== 'http') {
    throw new Error(
      `Invalid VITE_GOALY_API_MODE "${mode}". Expected "mock", "demo", "telegram", or "http".`,
    );
  }
  if (environment.isProduction && mode === 'mock') {
    throw new Error(
      'Production builds cannot use VITE_GOALY_API_MODE=mock. Use explicit demo, http, or Telegram mode.',
    );
  }
  return mode;
}

export interface CreateApiClientOptions {
  mode: ApiMode;
  mock?: MockAdapterOptions;
  http?: HttpAdapterOptions;
  getTelegramServerless?: () => TelegramServerlessSurface | undefined;
}

export function createApiClient(options: CreateApiClientOptions): EndpointTransport {
  if (options.mode === 'mock') return createMockAdapter(options.mock);
  if (options.mode === 'demo') {
    return createMockAdapter({ preset: 'showcase', ...options.mock });
  }
  if (options.mode === 'http') {
    if (!options.http?.baseUrl) {
      throw new Error('VITE_API_BASE_URL must be configured when VITE_GOALY_API_MODE=http.');
    }
    return createHttpAdapter(options.http);
  }
  return createTelegramAdapter(options.getTelegramServerless);
}

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? import.meta.env.VITE_GOALY_API_URL;
const mode = resolveApiMode({
  mode: import.meta.env.VITE_GOALY_API_MODE,
  isProduction: import.meta.env.PROD,
  apiBaseUrl,
});
export const API_MODE = mode;
const transport = createApiClient({
  mode,
  ...(mode === 'http' && apiBaseUrl ? { http: { baseUrl: apiBaseUrl } } : {}),
});

export function callEndpoint<Name extends EndpointName>(
  name: Name,
  input: EndpointInput<Name>,
): Promise<EndpointResult<Name>> {
  return transport.call(name, input);
}
