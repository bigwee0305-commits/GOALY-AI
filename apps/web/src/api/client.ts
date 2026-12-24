import type { EndpointInput, EndpointName, EndpointResult, EndpointTransport } from './contracts.js';
import { createMockAdapter, type MockAdapterOptions } from './mock-adapter.js';
import { createTelegramAdapter, type TelegramServerlessSurface } from './telegram-adapter.js';

export type ApiMode = 'mock' | 'telegram';

export interface ApiEnvironment {
  mode?: string;
  isProduction: boolean;
}

export function resolveApiMode(environment: ApiEnvironment): ApiMode {
  const configuredMode = environment.mode;
  const mode = configuredMode ?? (environment.isProduction ? 'telegram' : 'mock');

  if (mode !== 'mock' && mode !== 'telegram') {
    throw new Error(`Invalid VITE_GOALY_API_MODE "${mode}". Expected "mock" or "telegram".`);
  }
  if (environment.isProduction && mode !== 'telegram') {
    throw new Error('Production builds must use VITE_GOALY_API_MODE=telegram.');
  }
  return mode;
}

export interface CreateApiClientOptions {
  mode: ApiMode;
  mock?: MockAdapterOptions;
  getTelegramServerless?: () => TelegramServerlessSurface | undefined;
}

export function createApiClient(options: CreateApiClientOptions): EndpointTransport {
  if (options.mode === 'mock') return createMockAdapter(options.mock);
  return createTelegramAdapter(options.getTelegramServerless);
}

const mode = resolveApiMode({
  mode: import.meta.env.VITE_GOALY_API_MODE,
  isProduction: import.meta.env.PROD,
});
export const API_MODE = mode;
const transport = createApiClient({ mode });

export function callEndpoint<Name extends EndpointName>(
  name: Name,
  input: EndpointInput<Name>,
): Promise<EndpointResult<Name>> {
  return transport.call(name, input);
}
