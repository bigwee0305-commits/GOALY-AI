import type {
  ListGoalsQuery,
  ListGoalsResponse,
  StatsOverviewQuery,
  StatsOverviewResponse,
  TodayTasksQuery,
  TodayTasksResponse,
  UserPublic,
} from '@goaly/shared';

export const ENDPOINT_NAMES = {
  getProfile: 'getProfile',
  listGoals: 'listGoals',
  getTodayTasks: 'getTodayTasks',
  getStats: 'getStats',
} as const;

export interface GetProfileResponse {
  user: UserPublic;
}

export interface EndpointInputMap {
  getProfile: Record<string, never>;
  listGoals: ListGoalsQuery;
  getTodayTasks: TodayTasksQuery;
  getStats: StatsOverviewQuery;
}

export interface EndpointResultMap {
  getProfile: GetProfileResponse;
  listGoals: ListGoalsResponse;
  getTodayTasks: TodayTasksResponse;
  getStats: StatsOverviewResponse;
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
