import type { z } from 'zod';
import type { REMINDER_STATUSES, REMINDER_TYPES } from '../constants/index.js';
import type {
  checkInSchema,
  checkInStatusSchema,
  diaryEntrySchema,
  diaryMoodSchema,
  diaryPaperStyleSchema,
  goalHorizonSchema,
  goalPrioritySchema,
  goalSchema,
  goalStatusSchema,
  goalTypeSchema,
  goalVisualThemeSchema,
  metricDirectionSchema,
  metricModeSchema,
  milestoneSchema,
  milestoneStatusSchema,
  paceStatusSchema,
  planningConfigSchema,
  planningEngineModeSchema,
  statsRangeSchema,
  taskRecurrenceTypeSchema,
  taskSchema,
  taskStatusSchema,
  userGenderSchema,
  userPublicSchema,
} from '../schemas/index.js';

export type UserGender = z.infer<typeof userGenderSchema>;

export type GoalType = z.infer<typeof goalTypeSchema>;
export type GoalStatus = z.infer<typeof goalStatusSchema>;
export type GoalPriority = z.infer<typeof goalPrioritySchema>;
export type GoalHorizon = z.infer<typeof goalHorizonSchema>;
export type GoalVisualTheme = z.infer<typeof goalVisualThemeSchema>;
export type MetricMode = z.infer<typeof metricModeSchema>;
export type MetricDirection = z.infer<typeof metricDirectionSchema>;
export type PlanningEngineMode = z.infer<typeof planningEngineModeSchema>;

export type MilestoneStatus = z.infer<typeof milestoneStatusSchema>;

export type TaskRecurrenceType = z.infer<typeof taskRecurrenceTypeSchema>;
export type TaskStatus = z.infer<typeof taskStatusSchema>;

export type CheckInStatus = z.infer<typeof checkInStatusSchema>;
export type PaceStatus = z.infer<typeof paceStatusSchema>;
export type StatsRange = z.infer<typeof statsRangeSchema>;
export type DiaryMood = z.infer<typeof diaryMoodSchema>;
export type DiaryPaperStyle = z.infer<typeof diaryPaperStyleSchema>;

export type ReminderType = (typeof REMINDER_TYPES)[number];
export type ReminderStatus = (typeof REMINDER_STATUSES)[number];

export type UserPublic = z.infer<typeof userPublicSchema>;
export type PlanningConfig = z.infer<typeof planningConfigSchema>;
export type Goal = z.infer<typeof goalSchema>;
export type Milestone = z.infer<typeof milestoneSchema>;
export type Task = z.infer<typeof taskSchema>;
export type CheckIn = z.infer<typeof checkInSchema>;
export type DiaryEntry = z.infer<typeof diaryEntrySchema>;
