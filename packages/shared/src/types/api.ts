import type { z } from 'zod';
import type {
  aiChatMessageSchema,
  aiCoachFocusSchema,
  aiCoachRequestSchema,
  aiGoalInterviewRequestSchema,
  aiPlannedMilestoneSchema,
  aiPlannedTaskSchema,
  claimReferralSchema,
  createChallengeSchema,
  createCheckInRequestSchema,
  createGoalSchema,
  createMilestoneSchema,
  createStarsInvoiceSchema,
  createTaskSchema,
  customPlanSchema,
  joinChallengeSchema,
  listDiaryEntriesQuerySchema,
  listGoalsQuerySchema,
  nudgeChallengeSchema,
  proPlanIdSchema,
  removeDiaryPinSchema,
  resolvedCheckInInputSchema,
  setDiaryPinSchema,
  statsOverviewQuerySchema,
  telegramAuthRequestSchema,
  todayTasksQuerySchema,
  updateCheckInRequestSchema,
  updateGoalSchema,
  updateMilestoneSchema,
  updateTaskSchema,
  updateUserSettingsSchema,
  upsertDiaryEntrySchema,
  verifyDiaryPinSchema,
} from '../schemas/index.js';
import type { CheckIn, DiaryEntry, DiaryMood, Goal, Milestone, PaceStatus, Task, UserPublic } from './domain.js';

export interface ApiSuccessResponse<T> {
  ok: true;
  data: T;
}

export interface ApiErrorDetail {
  field: string;
  message: string;
}

export interface ApiErrorResponse {
  ok: false;
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
  };
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export interface HealthResponse {
  status: 'ok';
  service: string;
  version: string;
  environment: string;
  timestamp: string;
}

// Auth & User contracts
export type TelegramAuthRequest = z.infer<typeof telegramAuthRequestSchema>;
export interface TelegramAuthResponse {
  token: string;
  expires_at: string;
  user: UserPublic;
}

export type UpdateUserSettingsRequest = z.infer<typeof updateUserSettingsSchema>;
export interface UpdateUserSettingsResponse {
  user: UserPublic;
}

// Goal contracts
// Query request types use the schema input shape so defaulted fields remain optional.
export type ListGoalsQuery = z.input<typeof listGoalsQuerySchema>;
export type CreateGoalRequest = z.infer<typeof createGoalSchema>;
export type CreateGoalInput = z.input<typeof createGoalSchema>;
export type UpdateGoalRequest = z.infer<typeof updateGoalSchema>;
export type CreateMilestoneRequest = z.infer<typeof createMilestoneSchema>;
export type CreateMilestoneInput = z.input<typeof createMilestoneSchema>;
export type UpdateMilestoneRequest = z.infer<typeof updateMilestoneSchema>;

export interface GoalMetrics {
  progress_percent: number;
  pace_status: PaceStatus;
  days_remaining: number;
  required_daily_rate: number | null;
  current_daily_rate: number | null;
  streak_days: number;
  in_target_band?: boolean;
}

export interface GoalSummary extends Goal {
  progress_percent: number;
  pace_status: PaceStatus;
  days_remaining: number;
  active_task_count: number;
  today_date?: string;
  today_value?: number;
  today_target?: number | null;
  today_progress_percent?: number;
  today_completed?: boolean;
  today_check_in_notes?: string[];
}

export interface ListGoalsResponse {
  items: GoalSummary[];
  next_cursor: string | null;
}

export interface CreateGoalResponse {
  goal: Goal;
  milestones: Milestone[];
  tasks: Task[];
  notices: string[];
}

export interface GoalDetailResponse {
  goal: Goal;
  milestones: Milestone[];
  tasks: Task[];
  recent_check_ins: CheckIn[];
  metrics: GoalMetrics;
}

export interface UpdateGoalResponse {
  goal: Goal;
  recalculated: boolean;
}

export interface DeleteGoalResponse {
  id: string;
  status: 'archived';
  deleted_at: string;
}

// Task contracts
export type CreateTaskRequest = z.infer<typeof createTaskSchema>;
export type CreateTaskInput = z.input<typeof createTaskSchema>;
export type UpdateTaskRequest = z.infer<typeof updateTaskSchema>;
export type TodayTasksQuery = z.input<typeof todayTasksQuerySchema>;

export interface TodayTaskItem {
  id: string;
  goal_id: string;
  goal_title: string;
  title: string;
  recurrence_type: Task['recurrence_type'];
  progress_mode: Task['progress_mode'];
  target_amount: number | null;
  unit: string | null;
  due_date: string | null;
  is_overdue: boolean;
  today_check_ins: CheckIn[];
  today_total_delta: number;
}

export interface TodayTasksResponse {
  date: string;
  timezone: string;
  summary: {
    total: number;
    completed: number;
    remaining: number;
  };
  items: TodayTaskItem[];
}

// Check-in contracts
export type CreateCheckInRequest = z.infer<typeof createCheckInRequestSchema>;
export type CreateCheckInInput = z.input<typeof createCheckInRequestSchema>;
export type ResolvedCheckInInput = z.infer<typeof resolvedCheckInInputSchema>;
export type UpdateCheckInRequest = z.infer<typeof updateCheckInRequestSchema>;

export interface GoalProgressSnapshot {
  goal_id: string;
  current_value: number;
  target_value: number;
  progress_percent: number;
  pace_status: PaceStatus;
  goal_completed: boolean;
}

export interface CheckInMutationResponse {
  check_in: CheckIn;
  goal_progress: GoalProgressSnapshot;
  idempotent_replay: boolean;
}

export interface VoidCheckInResponse {
  id: string;
  voided_at: string;
  goal_progress: GoalProgressSnapshot;
}

// Stats contracts
export type StatsOverviewQuery = z.input<typeof statsOverviewQuerySchema>;

export interface DailyStatsPoint {
  date: string;
  completed_tasks: number;
  partial_tasks: number;
  skipped_tasks: number;
}

export interface StatsOverviewResponse {
  timezone: string;
  active_goals_count: number;
  completed_goals_count: number;
  today: {
    completed: number;
    total: number;
    completion_rate: number;
  };
  streak: {
    current_days: number;
    longest_days: number;
    done_days: number;
    partial_days: number;
  };
  goals_pace_breakdown: {
    ahead: number;
    on_track: number;
    behind: number;
  };
  daily_series: DailyStatsPoint[];
}

// AI (Gemini) contracts
export type AiChatMessage = z.infer<typeof aiChatMessageSchema>;
export type AiPlannedMilestone = z.infer<typeof aiPlannedMilestoneSchema>;
export type AiPlannedTask = z.infer<typeof aiPlannedTaskSchema>;
export type CustomPlanInput = z.input<typeof customPlanSchema>;
export type AiGoalInterviewRequest = z.input<typeof aiGoalInterviewRequestSchema>;
export type AiCoachFocus = z.infer<typeof aiCoachFocusSchema>;
export type AiCoachRequest = z.input<typeof aiCoachRequestSchema>;

export interface AiGoalDraft {
  goal: CreateGoalInput;
  milestones: AiPlannedMilestone[];
  tasks: AiPlannedTask[];
  notices: string[];
}

export interface AiGoalInterviewResponse {
  status: 'asking' | 'ready';
  assistant_message: string;
  quick_replies: string[];
  turn: number;
  max_turns: number;
  draft: AiGoalDraft | null;
  ai_powered: boolean;
  model: string | null;
}

export interface AiCoachResponse {
  headline: string;
  summary: string;
  action_items: string[];
  encouragement: string;
  generated_at: string;
  ai_powered: boolean;
  model: string | null;
}

// Personal Diary contracts
export type UpsertDiaryEntryRequest = z.infer<typeof upsertDiaryEntrySchema>;
export type UpsertDiaryEntryInput = z.input<typeof upsertDiaryEntrySchema>;
export type ListDiaryEntriesQuery = z.input<typeof listDiaryEntriesQuerySchema>;

export interface DiaryStatsSummary {
  total_entries: number;
  current_streak_days: number;
  favorite_count: number;
  top_mood: DiaryMood | null;
}

export interface ListDiaryEntriesResponse {
  items: DiaryEntry[];
  stats: DiaryStatsSummary;
}

export interface UpsertDiaryEntryResponse {
  entry: DiaryEntry;
  stats: DiaryStatsSummary;
}

export interface DeleteDiaryEntryResponse {
  id: string;
  deleted: true;
  stats: DiaryStatsSummary;
}

// Diary PIN Lock contracts
export type SetDiaryPinRequest = z.infer<typeof setDiaryPinSchema>;
export type VerifyDiaryPinRequest = z.infer<typeof verifyDiaryPinSchema>;
export type RemoveDiaryPinRequest = z.infer<typeof removeDiaryPinSchema>;

export interface DiaryPinStatusResponse {
  has_diary_pin: boolean;
}

export interface VerifyDiaryPinResponse {
  unlocked: boolean;
}

// Viral Buddy Challenges contracts
export type CreateChallengeRequest = z.input<typeof createChallengeSchema>;
export type JoinChallengeRequest = z.input<typeof joinChallengeSchema>;
export type NudgeChallengeRequest = z.infer<typeof nudgeChallengeSchema>;

export interface ChallengeMemberView {
  user_id: string;
  display_name: string;
  is_me: boolean;
  completed_days: number;
  streak_days: number;
  done_today: boolean;
  can_nudge: boolean;
  joined_at: string;
}

export interface ChallengeView {
  id: string;
  code: string;
  title: string;
  target_days: number;
  unit: string;
  daily_target: number;
  start_date: string;
  end_date: string;
  status: 'active' | 'completed';
  my_done_today: boolean;
  my_completed_days: number;
  my_streak_days: number;
  members: ChallengeMemberView[];
  invite_url: string | null;
  created_at: string;
}

export interface ListChallengesResponse {
  items: ChallengeView[];
  bot_username: string | null;
}

export interface MutateChallengeResponse {
  challenge: ChallengeView;
}

export interface NudgeChallengeResponse {
  sent: boolean;
  delivered_via_telegram: boolean;
  message: string;
}

export interface LeaveChallengeResponse {
  id: string;
  left: true;
}

// Referral & GOALY PRO contracts
export type ClaimReferralRequest = z.input<typeof claimReferralSchema>;

export interface GrowthSummaryResponse {
  referral_code: string;
  referral_count: number;
  friends_for_pro_month: number;
  pro_days_per_friend: number;
  is_pro: boolean;
  pro_until: string | null;
  pro_days_left: number;
  bot_username: string | null;
  invite_url: string | null;
}

export interface ClaimReferralResponse {
  claimed: boolean;
  pro_days_awarded: number;
  message: string;
  summary: GrowthSummaryResponse;
}

// Billing & GOALY PRO contracts
export type ProPlanId = z.infer<typeof proPlanIdSchema>;
export type CreateStarsInvoiceRequest = z.infer<typeof createStarsInvoiceSchema>;

export interface ProPlanOption {
  id: ProPlanId;
  title: string;
  duration_days: number;
  stars_price: number;
  uzs_price_label: string;
  badge: string | null;
}

export interface BillingPlansResponse {
  is_pro: boolean;
  pro_until: string | null;
  pro_days_left: number;
  free_limits: {
    max_active_goals: number;
    max_daily_ai_requests: number;
  };
  usage: {
    active_goals_count: number;
    today_ai_requests: number;
  };
  stars_enabled: boolean;
  support_username: string | null;
  plans: ProPlanOption[];
}

export interface CreateStarsInvoiceResponse {
  plan_id: ProPlanId;
  invoice_url: string;
  stars_price: number;
  duration_days: number;
}
