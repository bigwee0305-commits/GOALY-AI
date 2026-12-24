import type {
  GetProfileResponse,
  EndpointInput,
  EndpointName,
} from './contracts.js';
import { ENDPOINT_NAMES } from './contracts.js';
import { callEndpoint } from './client.js';

export * from './contracts.js';
export * from './errors.js';
export { createApiClient, resolveApiMode, type ApiMode } from './client.js';
export { createMockAdapter } from './mock-adapter.js';
export { createTelegramAdapter } from './telegram-adapter.js';

function call<Name extends EndpointName>(name: Name, input: EndpointInput<Name>) {
  return callEndpoint(name, input);
}

export const api = {
  getProfile: (): Promise<GetProfileResponse> => call(ENDPOINT_NAMES.getProfile, {}),
  listGoals: (input: EndpointInput<'listGoals'> = { limit: 20 }) =>
    call(ENDPOINT_NAMES.listGoals, input),
  getTodayTasks: (input: EndpointInput<'getTodayTasks'> = {}) =>
    call(ENDPOINT_NAMES.getTodayTasks, input),
  getStats: (input: EndpointInput<'getStats'> = { range: '30d' }) =>
    call(ENDPOINT_NAMES.getStats, input),
};
