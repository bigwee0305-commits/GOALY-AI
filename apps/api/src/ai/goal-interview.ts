import {
  createGoalSchema,
  customPlanSchema,
  type AiChatMessage,
  type AiGoalDraft,
  type AiGoalInterviewResponse,
  type AiPlannedMilestone,
  type AiPlannedTask,
  type CreateGoalInput,
  type GoalPriority,
  type GoalType,
  type MetricDirection,
  type MetricMode,
} from '@goaly/shared';
import {
  resolvePlanningEngine,
  type GeneratedPlan,
  type PlanGoalInput,
} from '../domain/planner.js';
import { addDays } from '../domain/timezone.js';
import type { GeminiClient } from './gemini-client.js';

const MAX_INTERVIEW_TURNS = 4;

interface RawGeminiInterviewOutput {
  status?: 'asking' | 'ready';
  assistant_message?: string;
  quick_replies?: string[];
  draft?: {
    title?: string;
    description?: string | null;
    goal_type?: GoalType;
    metric_mode?: MetricMode;
    metric_direction?: MetricDirection;
    unit?: string;
    start_value?: number;
    target_value?: number;
    deadline_days?: number;
    priority?: GoalPriority;
    milestones?: Array<{
      title?: string;
      target_value?: number | null;
      day_offset?: number;
    }>;
    tasks?: Array<{
      title?: string;
      recurrence_type?: 'once' | 'daily' | 'weekly';
      scheduled_weekdays?: number[] | null;
      weekly_target_count?: number | null;
      target_amount?: number | null;
      unit?: string | null;
    }>;
    notices?: string[];
  } | null;
}

const INTERVIEW_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['asking', 'ready'] },
    assistant_message: { type: 'string' },
    quick_replies: {
      type: 'array',
      items: { type: 'string' },
      maxItems: 4,
    },
    draft: {
      type: 'object',
      nullable: true,
      properties: {
        title: { type: 'string' },
        description: { type: 'string', nullable: true },
        goal_type: {
          type: 'string',
          enum: ['savings', 'reading', 'weight', 'language', 'running', 'business', 'custom'],
        },
        metric_mode: { type: 'string', enum: ['cumulative', 'measurement', 'habit'] },
        metric_direction: { type: 'string', enum: ['increase', 'decrease', 'maintain'] },
        unit: { type: 'string' },
        start_value: { type: 'number' },
        target_value: { type: 'number' },
        deadline_days: { type: 'integer' },
        priority: { type: 'string', enum: ['low', 'medium', 'high'] },
        milestones: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              target_value: { type: 'number', nullable: true },
              day_offset: { type: 'integer' },
            },
            required: ['title', 'day_offset'],
          },
          maxItems: 5,
        },
        tasks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              recurrence_type: { type: 'string', enum: ['once', 'daily', 'weekly'] },
              scheduled_weekdays: {
                type: 'array',
                items: { type: 'integer' },
                nullable: true,
              },
              weekly_target_count: { type: 'integer', nullable: true },
              target_amount: { type: 'number', nullable: true },
              unit: { type: 'string', nullable: true },
            },
            required: ['title', 'recurrence_type'],
          },
          maxItems: 4,
        },
        notices: {
          type: 'array',
          items: { type: 'string' },
          maxItems: 3,
        },
      },
      required: [
        'title',
        'goal_type',
        'metric_mode',
        'metric_direction',
        'unit',
        'start_value',
        'target_value',
        'deadline_days',
      ],
    },
  },
  required: ['status', 'assistant_message', 'quick_replies'],
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function normalizeAndValidateDraft(
  raw: NonNullable<RawGeminiInterviewOutput['draft']>,
  todayDate: string,
  aiPowered: boolean,
): AiGoalDraft {
  const goalType: GoalType = (
    ['savings', 'reading', 'weight', 'language', 'running', 'business', 'custom'] as const
  ).includes(raw.goal_type as GoalType)
    ? (raw.goal_type as GoalType)
    : 'custom';

  let metricMode: MetricMode = (['cumulative', 'measurement', 'habit'] as const).includes(
    raw.metric_mode as MetricMode,
  )
    ? (raw.metric_mode as MetricMode)
    : 'cumulative';

  // Enforce per-goal_type domain constraints cleanly
  if (goalType === 'savings' || goalType === 'reading' || goalType === 'business') {
    metricMode = 'cumulative';
  } else if (goalType === 'weight') {
    metricMode = 'measurement';
  } else if (goalType === 'language' && metricMode === 'measurement') {
    metricMode = 'cumulative';
  } else if (goalType === 'running' && metricMode === 'habit') {
    metricMode = 'cumulative';
  }

  let direction: MetricDirection = (['increase', 'decrease', 'maintain'] as const).includes(
    raw.metric_direction as MetricDirection,
  )
    ? (raw.metric_direction as MetricDirection)
    : 'increase';

  if (metricMode === 'habit') {
    direction = 'increase';
  } else if (direction === 'maintain' && metricMode !== 'measurement') {
    direction = 'increase';
  } else if (goalType === 'reading' || goalType === 'language' || goalType === 'running') {
    direction = 'increase';
  }

  let unit = (typeof raw.unit === 'string' ? raw.unit.trim() : '').slice(0, 32) || 'birlik';
  if (goalType === 'weight') {
    const low = unit.toLowerCase();
    unit = low === 'lb' ? 'lb' : 'kg';
  }

  let startValue = Number.isFinite(Number(raw.start_value)) ? round2(Number(raw.start_value)) : 0;
  let targetValue = Number.isFinite(Number(raw.target_value)) ? round2(Number(raw.target_value)) : 30;

  if (metricMode === 'habit') {
    startValue = 0;
    targetValue = Math.max(1, Math.round(Math.abs(targetValue) || 30));
  } else if (goalType === 'weight') {
    const min = unit === 'lb' ? 44 : 20;
    const max = unit === 'lb' ? 660 : 300;
    startValue = clamp(startValue || (unit === 'lb' ? 170 : 78), min, max);
    targetValue = clamp(targetValue || (unit === 'lb' ? 160 : 73), min, max);
    if (direction === 'decrease' && targetValue >= startValue) {
      targetValue = Math.max(min, round2(startValue - 4));
    } else if (direction === 'increase' && targetValue <= startValue) {
      targetValue = Math.min(max, round2(startValue + 4));
    }
  } else {
    if (
      (goalType === 'savings' ||
        goalType === 'reading' ||
        goalType === 'language' ||
        goalType === 'running' ||
        goalType === 'business') &&
      startValue < 0
    ) {
      startValue = 0;
    }
    if (direction === 'increase' && targetValue <= startValue) {
      targetValue = round2(startValue + Math.max(1, Math.abs(targetValue) || 30));
    } else if (direction === 'decrease' && targetValue >= startValue) {
      targetValue = round2(Math.max(0, startValue - Math.max(1, Math.abs(startValue * 0.2) || 10)));
      if (targetValue >= startValue) {
        startValue = round2(targetValue + 10);
      }
    }
  }

  const deadlineDays = clamp(
    Math.round(Number(raw.deadline_days) || 30),
    3,
    365,
  );
  const startDate = todayDate;
  const deadlineDate = addDays(startDate, deadlineDays);

  const priority: GoalPriority = (['low', 'medium', 'high'] as const).includes(
    raw.priority as GoalPriority,
  )
    ? (raw.priority as GoalPriority)
    : 'medium';

  const title =
    (typeof raw.title === 'string' ? raw.title.trim() : '').slice(0, 120) || 'Shaxsiy maqsad';
  const description =
    typeof raw.description === 'string' && raw.description.trim().length > 0
      ? raw.description.trim().slice(0, 1000)
      : null;

  const candidateGoal: CreateGoalInput = {
    title,
    description,
    goal_type: goalType,
    metric_mode: metricMode,
    metric_direction: direction,
    unit,
    start_value: startValue,
    target_value: targetValue,
    start_date: startDate,
    deadline_date: deadlineDate,
    priority,
    planning_mode: aiPowered ? 'ai' : 'rule-based',
    auto_plan: true,
  };

  const validatedGoal = createGoalSchema.parse(candidateGoal);

  // Build deterministic fallback plan for safety / missing pieces
  const fallbackPlan = resolvePlanningEngine('rule-based')!.generatePlan({
    title: validatedGoal.title,
    goal_type: validatedGoal.goal_type,
    metric_mode: validatedGoal.metric_mode,
    metric_direction: validatedGoal.metric_direction,
    unit: validatedGoal.unit,
    start_value: validatedGoal.start_value,
    target_value: validatedGoal.target_value,
    start_date: validatedGoal.start_date,
    deadline_date: validatedGoal.deadline_date,
  });

  const milestones: AiPlannedMilestone[] = [];
  if (Array.isArray(raw.milestones) && raw.milestones.length > 0) {
    for (const m of raw.milestones.slice(0, 5)) {
      const mTitle = typeof m.title === 'string' ? m.title.trim().slice(0, 140) : '';
      if (!mTitle) continue;
      const offset = clamp(Math.round(Number(m.day_offset) || 1), 0, deadlineDays);
      const tv =
        m.target_value !== null && m.target_value !== undefined && Number.isFinite(Number(m.target_value))
          ? round2(Number(m.target_value))
          : null;
      milestones.push({
        title: mTitle,
        target_value: tv,
        target_date: addDays(startDate, offset),
      });
    }
  }

  const tasks: AiPlannedTask[] = [];
  if (Array.isArray(raw.tasks) && raw.tasks.length > 0) {
    for (const t of raw.tasks.slice(0, 4)) {
      const tTitle = typeof t.title === 'string' ? t.title.trim().slice(0, 160) : '';
      if (!tTitle) continue;
      const rec: 'once' | 'daily' | 'weekly' =
        t.recurrence_type === 'daily' || t.recurrence_type === 'weekly' || t.recurrence_type === 'once'
          ? t.recurrence_type
          : 'daily';

      let scheduledWeekdays: number[] | null = null;
      let weeklyTargetCount: number | null = null;
      if (rec === 'weekly') {
        const cleanDays = Array.isArray(t.scheduled_weekdays)
          ? Array.from(
              new Set(
                t.scheduled_weekdays
                  .map((d) => Math.round(Number(d)))
                  .filter((d) => Number.isInteger(d) && d >= 1 && d <= 7),
              ),
            ).sort((a, b) => a - b)
          : [];
        scheduledWeekdays = cleanDays.length > 0 ? cleanDays : [1, 3, 5];
        weeklyTargetCount = clamp(
          Math.round(Number(t.weekly_target_count) || scheduledWeekdays.length),
          1,
          7,
        );
      }

      const rawAmount =
        t.target_amount !== null && t.target_amount !== undefined && Number.isFinite(Number(t.target_amount))
          ? round2(Number(t.target_amount))
          : null;
      const targetAmount =
        validatedGoal.metric_mode === 'cumulative' && rawAmount !== null && rawAmount > 0
          ? rawAmount
          : null;

      tasks.push({
        title: tTitle,
        recurrence_type: rec,
        scheduled_weekdays: scheduledWeekdays,
        weekly_target_count: weeklyTargetCount,
        due_date: rec === 'once' ? deadlineDate : null,
        target_amount: targetAmount,
        unit: targetAmount !== null ? (t.unit?.trim().slice(0, 32) || validatedGoal.unit) : null,
        progress_mode: validatedGoal.metric_mode,
      });
    }
  }

  const notices: string[] = [];
  if (Array.isArray(raw.notices)) {
    for (const note of raw.notices.slice(0, 3)) {
      if (typeof note === 'string' && note.trim()) notices.push(note.trim().slice(0, 300));
    }
  }
  if (validatedGoal.goal_type === 'weight') {
    const safetyNotice =
      'Vazn maqsadlari faqat o‘lchov kuzatuvi uchundir; ovqatlanish yoki tibbiy qarorlar uchun mutaxassisga murojaat qiling.';
    if (!notices.some((n) => n.toLowerCase().includes('tibbiy'))) {
      notices.push(safetyNotice);
    }
  }

  const finalPlan = customPlanSchema.parse({
    milestones:
      milestones.length > 0
        ? milestones
        : fallbackPlan.milestones.map((m) => ({
            title: m.title,
            target_value: m.target_value,
            target_date: m.target_date,
          })),
    tasks:
      tasks.length > 0
        ? tasks
        : fallbackPlan.tasks.map((t) => ({
            title: t.title,
            recurrence_type: t.recurrence_type,
            scheduled_weekdays: t.scheduled_weekdays,
            weekly_target_count: t.weekly_target_count,
            due_date: t.due_date,
            target_amount: t.target_amount,
            unit: t.unit,
            progress_mode: t.progress_mode,
          })),
    notices: notices.length > 0 ? notices : fallbackPlan.notices,
  });

  return {
    goal: {
      ...validatedGoal,
      custom_plan: finalPlan,
    },
    milestones: finalPlan.milestones,
    tasks: finalPlan.tasks,
    notices: finalPlan.notices,
  };
}

function inferGoalTypeFromText(text: string): GoalType {
  const low = text.toLowerCase();
  if (/kitob|sahifa|o‘qi|o'qi|read|book|книг/.test(low)) return 'reading';
  if (/ingliz|ielts|til|so‘z|so'z|english|рус|язык|arabic|nemis|koreys/.test(low)) return 'language';
  if (/yugur|km|run|sport|marafon|бег/.test(low)) return 'running';
  if (/pul|so‘m|so'm|dollar|\$|jamg‘ar|jamg'ar|save|money|денег/.test(low)) return 'savings';
  if (/vazn|kg|ozish|semir|weight|вес/.test(low)) return 'weight';
  if (/biznes|loyiha|mijoz|savdo|startup|business|бизнес/.test(low)) return 'business';
  return 'custom';
}

function extractFirstNumber(text: string): number | null {
  const match = /\b(\d+(?:[.,]\d+)?)\b/.exec(text);
  if (!match) return null;
  const num = Number(match[1]!.replace(',', '.'));
  return Number.isFinite(num) && num > 0 ? num : null;
}

function extractDays(text: string): number {
  const low = text.toLowerCase();
  const monthMatch = /(\d+)\s*(?:oy|month|мес)/.exec(low);
  if (monthMatch) return clamp(Number(monthMatch[1]) * 30, 7, 365);
  const weekMatch = /(\d+)\s*(?:hafta|week|нед)/.exec(low);
  if (weekMatch) return clamp(Number(weekMatch[1]) * 7, 7, 365);
  const dayMatch = /(\d+)\s*(?:kun|day|дн)/.exec(low);
  if (dayMatch) return clamp(Number(dayMatch[1]), 3, 365);
  return 30;
}

function buildFallbackInterviewResponse(
  messages: readonly AiChatMessage[],
  todayDate: string,
): AiGoalInterviewResponse {
  const userMessages = messages.filter((m) => m.role === 'user');
  const turn = userMessages.length;
  const combined = userMessages.map((m) => m.text).join(' ');
  const goalType = inferGoalTypeFromText(combined);

  if (turn <= 1) {
    return {
      status: 'asking',
      assistant_message:
        'Ajoyib maqsad! Aniq reja tuzishim uchun ayting-chi: qancha muddat ichida va qanday aniq natijaga erishmoqchisiz?',
      quick_replies: ['30 kun ichida', '60 kun (2 oy)', '90 kun (3 oy)', 'Har kuni 30 daqiqa'],
      turn,
      max_turns: MAX_INTERVIEW_TURNS,
      draft: null,
      ai_powered: false,
      model: null,
    };
  }

  const deadlineDays = extractDays(combined);
  const firstUserGoal = userMessages[0]?.text.trim().slice(0, 90) || 'Shaxsiy maqsad';
  const defaults: Record<
    GoalType,
    { unit: string; mode: MetricMode; direction: MetricDirection; start: number; target: number }
  > = {
    reading: { unit: 'sahifa', mode: 'cumulative', direction: 'increase', start: 0, target: 300 },
    language: { unit: 'dars', mode: 'cumulative', direction: 'increase', start: 0, target: 30 },
    running: { unit: 'km', mode: 'cumulative', direction: 'increase', start: 0, target: 50 },
    savings: { unit: 'mln so‘m', mode: 'cumulative', direction: 'increase', start: 0, target: 5 },
    weight: { unit: 'kg', mode: 'measurement', direction: 'decrease', start: 80, target: 75 },
    business: { unit: 'vazifa', mode: 'cumulative', direction: 'increase', start: 0, target: 20 },
    custom: { unit: 'kun', mode: 'habit', direction: 'increase', start: 0, target: Math.min(deadlineDays, 30) },
  };
  const preset = defaults[goalType];
  const detectedNum = extractFirstNumber(userMessages[1]?.text ?? combined);
  const target =
    goalType === 'weight'
      ? preset.target
      : detectedNum && detectedNum !== deadlineDays
        ? detectedNum
        : preset.target;

  const draft = normalizeAndValidateDraft(
    {
      title: firstUserGoal,
      description: `Suhbat asosida tuzilgan ${deadlineDays} kunlik reja.`,
      goal_type: goalType,
      metric_mode: preset.mode,
      metric_direction: preset.direction,
      unit: preset.unit,
      start_value: preset.start,
      target_value: target,
      deadline_days: deadlineDays,
      priority: 'medium',
    },
    todayDate,
    false,
  );

  return {
    status: 'ready',
    assistant_message:
      'Javoblaringiz asosida maqsad, bosqichlar va kunlik vazifalarni tayyorladim. Ko‘rib chiqib, saqlash tugmasini bosing!',
    quick_replies: [],
    turn,
    max_turns: MAX_INTERVIEW_TURNS,
    draft,
    ai_powered: false,
    model: null,
  };
}

export async function runGoalInterview(params: {
  messages: readonly AiChatMessage[];
  todayDate: string;
  languageCode?: string;
  geminiClient: GeminiClient | null;
}): Promise<AiGoalInterviewResponse> {
  const userTurns = params.messages.filter((m) => m.role === 'user').length;
  const forceReady = userTurns >= MAX_INTERVIEW_TURNS;

  if (!params.geminiClient) {
    return buildFallbackInterviewResponse(params.messages, params.todayDate);
  }

  const transcript = params.messages
    .map((m) => `${m.role === 'user' ? 'Foydalanuvchi' : 'GOALY AI'}: ${m.text}`)
    .join('\n');

  const systemInstruction = [
    'Sen GOALY AI shaxsiy maqsad rejalashtiruvchi yordamchisisiz. Foydalanuvchi bilan faqat o‘zbek tilida (yoki foydalanuvchi yozgan tilda) samimiy, qisqa va aniq suhbatlash.',
    `Bugungi sana: ${params.todayDate}.`,
    'Vazifang: foydalanuvchidan 2-3 ta qisqa aniqlashtiruvchi savol so‘rab (har javobda faqat BITTA savol va 3-4 ta qisqa quick_replies tugma variantini ber!), keyin esa to‘liq, realistik maqsad rejasi (draft) tuzib berish.',
    forceReady
      ? 'MUHIM: Bu yakuniy bosqich — status ALBATTA "ready" bo‘lsin va to‘liq draft (title, goal_type, metric_mode, metric_direction, unit, start_value, target_value, deadline_days, milestones, tasks) qaytar!'
      : 'Agar foydalanuvchi allaqachon aniq maqsad, miqdor va muddatni aytgan bo‘lsa (yoki 2-3 savolga javob bergan bo‘lsa), status="ready" qilib tayyor draft qaytar. Aks holda status="asking" qilib 1 ta aniq savol so‘ra.',
    'Domen qoidalari:',
    '- goal_type: savings, reading, business -> metric_mode="cumulative".',
    '- goal_type: weight -> metric_mode="measurement", unit="kg" (tibbiy yoki dieta tavsiyasi BERMA, faqat kuzatuv rejasi!).',
    '- goal_type: language -> metric_mode="cumulative" yoki "habit".',
    '- goal_type: running -> metric_mode="cumulative" yoki "measurement".',
    '- goal_type: custom -> cumulative, measurement yoki habit.',
    '- habit uchun start_value=0, target_value>=1 butun son, metric_direction="increase".',
    '- increase uchun target_value > start_value; decrease uchun target_value < start_value.',
    '- milestones: 2-4 ta mantiqiy bosqich (day_offset 1..deadline_days oralig‘ida).',
    '- tasks: 1-3 ta amaliy kunlik (daily) yoki haftalik (weekly) vazifa.',
  ].join('\n');

  try {
    const result = await params.geminiClient.generateJson<RawGeminiInterviewOutput>({
      systemInstruction,
      input: `Suhbat tarixi (foydalanuvchi javoblari soni: ${userTurns}/${MAX_INTERVIEW_TURNS}):\n${transcript}`,
      schema: INTERVIEW_RESPONSE_SCHEMA,
      temperature: 0.35,
      maxOutputTokens: 1600,
    });

    const raw = result.data;
    const isReady = forceReady || (raw.status === 'ready' && Boolean(raw.draft));

    if (isReady && raw.draft) {
      const draft = normalizeAndValidateDraft(raw.draft, params.todayDate, true);
      return {
        status: 'ready',
        assistant_message:
          (typeof raw.assistant_message === 'string' && raw.assistant_message.trim()) ||
          'Sizning javoblaringiz asosida shaxsiy rejangiz tayyor! Quyidagi maqsad, bosqich va vazifalarni tekshirib saqlang.',
        quick_replies: [],
        turn: userTurns,
        max_turns: MAX_INTERVIEW_TURNS,
        draft,
        ai_powered: true,
        model: result.model,
      };
    }

    const question =
      (typeof raw.assistant_message === 'string' && raw.assistant_message.trim()) ||
      'Ajoyib! Ushbu maqsad uchun qancha muddat va kunlik qancha vaqt ajrata olasiz?';
    const quickReplies = Array.isArray(raw.quick_replies)
      ? raw.quick_replies
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => item.trim().slice(0, 60))
          .slice(0, 4)
      : ['30 kun ichida', '60 kun ichida', '90 kun ichida'];

    return {
      status: 'asking',
      assistant_message: question,
      quick_replies: quickReplies,
      turn: userTurns,
      max_turns: MAX_INTERVIEW_TURNS,
      draft: null,
      ai_powered: true,
      model: result.model,
    };
  } catch (err) {
    console.error(
      JSON.stringify({
        message: 'gemini_goal_interview_fallback',
        error: err instanceof Error ? err.name : 'UnknownError',
      }),
    );
    return buildFallbackInterviewResponse(params.messages, params.todayDate);
  }
}

export async function generateAiPlanForGoal(
  goal: PlanGoalInput,
  geminiClient: GeminiClient | null,
): Promise<GeneratedPlan> {
  const fallback = resolvePlanningEngine('rule-based')!.generatePlan(goal);
  if (!geminiClient) return fallback;

  const interviewLikePrompt = [
    `Maqsad: ${goal.title}`,
    `Yo‘nalish: ${goal.goal_type}`,
    `O‘lchov: ${goal.metric_mode} (${goal.metric_direction}), ${goal.start_value} -> ${goal.target_value} ${goal.unit}`,
    `Muddat: ${goal.start_date} dan ${goal.deadline_date} gacha`,
  ].join('\n');

  try {
    const startMs = Date.parse(`${goal.start_date}T00:00:00.000Z`);
    const endMs = Date.parse(`${goal.deadline_date}T00:00:00.000Z`);
    const deadlineDays = Math.max(1, Math.round((endMs - startMs) / 86_400_000));

    const res = await geminiClient.generateJson<RawGeminiInterviewOutput>({
      systemInstruction:
        'Sen GOALY AI rejalashtiruvchisisiz. Berilgan maqsad uchun status="ready" bilan o‘zbek tilida 3-4 ta aniq bosqich (milestones) va 1-3 ta amaliy kunlik/haftalik vazifa (tasks) tuz. Vazn maqsadida tibbiy tavsiya berma.',
      input: interviewLikePrompt,
      schema: INTERVIEW_RESPONSE_SCHEMA,
      temperature: 0.3,
      maxOutputTokens: 1400,
    });

    if (!res.data.draft) return fallback;
    const normalized = normalizeAndValidateDraft(
      {
        ...res.data.draft,
        title: goal.title,
        goal_type: goal.goal_type,
        metric_mode: goal.metric_mode,
        metric_direction: goal.metric_direction,
        unit: goal.unit,
        start_value: goal.start_value,
        target_value: goal.target_value,
        deadline_days: deadlineDays,
      },
      goal.start_date,
      true,
    );

    return {
      milestones: normalized.milestones.map((m, idx) => ({
        title: m.title,
        sort_order: idx,
        target_value: m.target_value,
        target_date: m.target_date,
      })),
      tasks: normalized.tasks.map((t, idx) => ({
        title: t.title,
        recurrence_type: t.recurrence_type,
        scheduled_weekdays: t.scheduled_weekdays,
        weekly_target_count: t.weekly_target_count,
        due_date: t.due_date,
        target_amount: t.target_amount,
        unit: t.unit,
        progress_mode: t.progress_mode,
        sort_order: idx,
      })),
      notices: normalized.notices,
    };
  } catch {
    return fallback;
  }
}
