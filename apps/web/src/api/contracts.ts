import type {
  AiCoachRequest,
  AiCoachResponse,
  AiGoalInterviewRequest,
  AiGoalInterviewResponse,
  BillingPlansResponse,
  ClaimReferralRequest,
  ClaimReferralResponse,
  CreateChallengeRequest,
  CreateStarsInvoiceRequest,
  CreateStarsInvoiceResponse,
  DeleteDiaryEntryResponse,
  DiaryPinStatusResponse,
  GrowthSummaryResponse,
  JoinChallengeRequest,
  LeaveChallengeResponse,
  ListChallengesResponse,
  ListDiaryEntriesQuery,
  ListDiaryEntriesResponse,
  ListGoalsQuery,
  ListGoalsResponse,
  MutateChallengeResponse,
  NudgeChallengeRequest,
  NudgeChallengeResponse,
  RemoveDiaryPinRequest,
  SetDiaryPinRequest,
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
  UpsertDiaryEntryInput,
  UpsertDiaryEntryResponse,
  UserPublic,
  UpdateUserSettingsRequest,
  UpdateUserSettingsResponse,
  VerifyDiaryPinRequest,
  VerifyDiaryPinResponse,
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
  listDiaryEntries: 'listDiaryEntries',
  upsertDiaryEntry: 'upsertDiaryEntry',
  deleteDiaryEntry: 'deleteDiaryEntry',
  setDiaryPin: 'setDiaryPin',
  verifyDiaryPin: 'verifyDiaryPin',
  removeDiaryPin: 'removeDiaryPin',
  getGrowthSummary: 'getGrowthSummary',
  claimReferral: 'claimReferral',
  listChallenges: 'listChallenges',
  createChallenge: 'createChallenge',
  joinChallenge: 'joinChallenge',
  checkInChallenge: 'checkInChallenge',
  nudgeChallenge: 'nudgeChallenge',
  leaveChallenge: 'leaveChallenge',
  getBillingPlans: 'getBillingPlans',
  createStarsInvoice: 'createStarsInvoice',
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
  listDiaryEntries: ListDiaryEntriesQuery;
  upsertDiaryEntry: UpsertDiaryEntryInput;
  deleteDiaryEntry: { entry_id: string };
  setDiaryPin: SetDiaryPinRequest;
  verifyDiaryPin: VerifyDiaryPinRequest;
  removeDiaryPin: RemoveDiaryPinRequest;
  getGrowthSummary: Record<string, never>;
  claimReferral: ClaimReferralRequest;
  listChallenges: Record<string, never>;
  createChallenge: CreateChallengeRequest;
  joinChallenge: JoinChallengeRequest;
  checkInChallenge: { challenge_id: string };
  nudgeChallenge: { challenge_id: string } & NudgeChallengeRequest;
  leaveChallenge: { challenge_id: string };
  getBillingPlans: Record<string, never>;
  createStarsInvoice: CreateStarsInvoiceRequest;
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
  listDiaryEntries: ListDiaryEntriesResponse;
  upsertDiaryEntry: UpsertDiaryEntryResponse;
  deleteDiaryEntry: DeleteDiaryEntryResponse;
  setDiaryPin: DiaryPinStatusResponse;
  verifyDiaryPin: VerifyDiaryPinResponse;
  removeDiaryPin: DiaryPinStatusResponse;
  getGrowthSummary: GrowthSummaryResponse;
  claimReferral: ClaimReferralResponse;
  listChallenges: ListChallengesResponse;
  createChallenge: MutateChallengeResponse;
  joinChallenge: MutateChallengeResponse;
  checkInChallenge: MutateChallengeResponse;
  nudgeChallenge: NudgeChallengeResponse;
  leaveChallenge: LeaveChallengeResponse;
  getBillingPlans: BillingPlansResponse;
  createStarsInvoice: CreateStarsInvoiceResponse;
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
