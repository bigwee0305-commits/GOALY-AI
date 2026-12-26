import type {
  GetProfileResponse,
  EndpointInput,
  EndpointName,
} from './contracts.js';
import { ENDPOINT_NAMES } from './contracts.js';
import { callEndpoint } from './client.js';

export * from './contracts.js';
export * from './errors.js';
export { createApiClient, isDemoMode, resolveApiMode, type ApiMode } from './client.js';
export { createHttpAdapter } from './http-adapter.js';
export { createMockAdapter } from './mock-adapter.js';
export { createTelegramAdapter } from './telegram-adapter.js';

function call<Name extends EndpointName>(name: Name, input: EndpointInput<Name>) {
  return callEndpoint(name, input);
}

export const api = {
  getProfile: (): Promise<GetProfileResponse> => call(ENDPOINT_NAMES.getProfile, {}),
  updateSettings: (input: EndpointInput<'updateSettings'>) =>
    call(ENDPOINT_NAMES.updateSettings, input),
  listGoals: (input: EndpointInput<'listGoals'> = { limit: 20 }) =>
    call(ENDPOINT_NAMES.listGoals, input),
  createGoal: (input: EndpointInput<'createGoal'>) => call(ENDPOINT_NAMES.createGoal, input),
  getGoal: (goalId: string) => call(ENDPOINT_NAMES.getGoal, { goal_id: goalId }),
  updateGoal: (goalId: string, patch: Omit<EndpointInput<'updateGoal'>, 'goal_id'>) =>
    call(ENDPOINT_NAMES.updateGoal, { goal_id: goalId, ...patch }),
  deleteGoal: (goalId: string) => call(ENDPOINT_NAMES.deleteGoal, { goal_id: goalId }),
  getTodayTasks: (input: EndpointInput<'getTodayTasks'> = {}) =>
    call(ENDPOINT_NAMES.getTodayTasks, input),
  createCheckIn: (goalId: string, input: Omit<EndpointInput<'createCheckIn'>, 'goal_id'>) =>
    call(ENDPOINT_NAMES.createCheckIn, { goal_id: goalId, ...input }),
  getStats: (input: EndpointInput<'getStats'> = { range: '30d' }) =>
    call(ENDPOINT_NAMES.getStats, input),
  aiGoalInterview: (input: EndpointInput<'aiGoalInterview'>) =>
    call(ENDPOINT_NAMES.aiGoalInterview, input),
  getAiCoach: (input: EndpointInput<'getAiCoach'> = { focus: 'daily' }) =>
    call(ENDPOINT_NAMES.getAiCoach, input),
  listDiaryEntries: (input: EndpointInput<'listDiaryEntries'> = {}) =>
    call(ENDPOINT_NAMES.listDiaryEntries, input),
  upsertDiaryEntry: (input: EndpointInput<'upsertDiaryEntry'>) =>
    call(ENDPOINT_NAMES.upsertDiaryEntry, input),
  deleteDiaryEntry: (entryId: string) =>
    call(ENDPOINT_NAMES.deleteDiaryEntry, { entry_id: entryId }),
  setDiaryPin: (input: EndpointInput<'setDiaryPin'>) =>
    call(ENDPOINT_NAMES.setDiaryPin, input),
  verifyDiaryPin: (input: EndpointInput<'verifyDiaryPin'>) =>
    call(ENDPOINT_NAMES.verifyDiaryPin, input),
  removeDiaryPin: (input: EndpointInput<'removeDiaryPin'>) =>
    call(ENDPOINT_NAMES.removeDiaryPin, input),
  getGrowthSummary: () => call(ENDPOINT_NAMES.getGrowthSummary, {}),
  claimReferral: (code: string) => call(ENDPOINT_NAMES.claimReferral, { code }),
  listChallenges: () => call(ENDPOINT_NAMES.listChallenges, {}),
  createChallenge: (input: EndpointInput<'createChallenge'>) =>
    call(ENDPOINT_NAMES.createChallenge, input),
  joinChallenge: (code: string) => call(ENDPOINT_NAMES.joinChallenge, { code }),
  checkInChallenge: (challengeId: string) =>
    call(ENDPOINT_NAMES.checkInChallenge, { challenge_id: challengeId }),
  nudgeChallenge: (challengeId: string, targetUserId: string) =>
    call(ENDPOINT_NAMES.nudgeChallenge, {
      challenge_id: challengeId,
      target_user_id: targetUserId,
    }),
  leaveChallenge: (challengeId: string) =>
    call(ENDPOINT_NAMES.leaveChallenge, { challenge_id: challengeId }),
  getBillingPlans: () => call(ENDPOINT_NAMES.getBillingPlans, {}),
  createStarsInvoice: (input: EndpointInput<'createStarsInvoice'>) =>
    call(ENDPOINT_NAMES.createStarsInvoice, input),
};
