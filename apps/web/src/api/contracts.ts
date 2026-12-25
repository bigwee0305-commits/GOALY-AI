import type {
  AiCoachRequest,
  AiCoachResponse,
  AiGoalInterviewRequest,
  AiGoalInterviewResponse,
  ListGoalsQuery,
  ListGoalsResponse,
  CreateGoalInput,
  CreateGoalResponse,
  CreateCheckInInput,
  CheckInMutationResponse,
  DeleteGoalResponse,
  GoalDetailResponse,
  UpdateGoalRequest,
  UpdateGoalResponse,
  StatsOverviewQuery,
  StatsOverviewResponse,
  TodayTasksQuery,
  TodayTasksResponse,
  UserPublic,
  UpdateUserSettingsRequest,
  UpdateUserSettingsResponse,
} from '@goaly/shared';

export const ENDPOINT_NAMES = {
  getProfile: 'getProfile',
  updateSettings: 'updateSettings',
  listGoals: 'listGoals',
  createGoal: 'createGoal',
  getGoal: 'getGoal',
  updateGoal: 'updateGoal',
  deleteGoal: 'deleteGoal',
  getTodayTasks: 'getTodayTasks',
  createCheckIn: 'createCheckIn',
  getStats: 'getStats',
  aiGoalInterview: 'aiGoalInterview',
  getAiCoach: 'getAiCoach',
} as const;

export interface GetProfileResponse {
  user: UserPublic;
}

export interface EndpointInputMap {
  getProfile: Record<string, never>;
  updateSettings: UpdateUserSettingsRequest;
  listGoals: ListGoalsQuery;
  createGoal: CreateGoalInput;
  getGoal: { goal_id: string };
  updateGoal: { goal_id: string } & UpdateGoalRequest;
  deleteGoal: { goal_id: string };
  getTodayTasks: TodayTasksQuery;
  createCheckIn: { goal_id: string } & CreateCheckInInput;
  getStats: StatsOverviewQuery;
  aiGoalInterview: AiGoalInterviewRequest;
  getAiCoach: AiCoachRequest;
}

export interface EndpointResultMap {
  getProfile: GetProfileResponse;
  updateSettings: UpdateUserSettingsResponse;
  listGoals: ListGoalsResponse;
  createGoal: CreateGoalResponse;
  getGoal: GoalDetailResponse;
  updateGoal: UpdateGoalResponse;
  deleteGoal: DeleteGoalResponse;
  getTodayTasks: TodayTasksResponse;
  createCheckIn: CheckInMutationResponse;
  getStats: StatsOverviewResponse;
  aiGoalInterview: AiGoalInterviewResponse;
  getAiCoach: AiCoachResponse;
}

export type EndpointName = keyof EndpointInputMap;
export type EndpointInput<Name extends EndpointName> = EndpointInputMap[Name];
export type EndpointResult<Name extends EndpointName> = EndpointResultMap[Name];

export interface EndpointTransport {
  call<Name extends EndpointName>(
    name: Name,
    input: EndpointInput<Name>,
  ): Promise<EndpointResult<Name>>;
}
