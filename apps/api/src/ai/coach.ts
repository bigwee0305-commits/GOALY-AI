import type { AiCoachFocus, AiCoachResponse, UserPublic } from '@goaly/shared';
import type { D1Database } from '../db/d1.js';
import { createGoalRepository } from '../db/repositories.js';
import { computeGoalMetrics, toPublicGoal } from '../domain/progress.js';
import { getLocalDate } from '../domain/timezone.js';
import { buildStatsOverview } from '../routes/stats.js';
import { buildTodayTasksResponse } from '../routes/tasks.js';
import type { GeminiClient } from './gemini-client.js';

interface RawCoachOutput {
  headline?: string;
  summary?: string;
  action_items?: string[];
  encouragement?: string;
}

const COACH_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    headline: { type: 'string' },
    summary: { type: 'string' },
    action_items: {
      type: 'array',
      items: { type: 'string' },
      minItems: 1,
      maxItems: 3,
    },
    encouragement: { type: 'string' },
  },
  required: ['headline', 'summary', 'action_items', 'encouragement'],
};

function buildDeterministicCoach(params: {
  firstName: string;
  activeGoals: Array<{ title: string; progress_percent: number; pace_status: string; days_remaining: number }>;
  todayCompleted: number;
  todayTotal: number;
  remainingTaskTitles: string[];
  streakDays: number;
  nowIso: string;
}): AiCoachResponse {
  if (params.activeGoals.length === 0) {
    return {
      headline: `Boshlash uchun ajoyib kun, ${params.firstName}!`,
      summary:
        'Hozircha faol maqsadingiz yo‘q. Birinchi aniq maqsadingizni tuzib, kunlik kichik qadamlar bilan harakatni boshlang.',
      action_items: [
        'AI bilan suhbat orqali 30 kunlik ilk maqsadingizni yarating.',
        'Kuniga 15–30 daqiqa vaqt ajratish oson bo‘lgan 1 ta yo‘nalishni tanlang.',
      ],
      encouragement: 'Eng muhim qadam — birinchisini boshlash!',
      generated_at: params.nowIso,
      ai_powered: false,
      model: null,
    };
  }

  const behindGoal = params.activeGoals.find((g) => g.pace_status === 'behind');
  const topGoal = [...params.activeGoals].sort((a, b) => b.progress_percent - a.progress_percent)[0]!;
  const remaining = Math.max(0, params.todayTotal - params.todayCompleted);

  const headline =
    params.todayTotal > 0 && remaining === 0
      ? `Zo‘r natija — bugungi reja 100% bajarildi!`
      : params.streakDays >= 3
        ? `${params.streakDays} kunlik seriyani davom ettiring!`
        : `Bugun ${remaining} ta qadam sizni kutmoqda`;

  const summary =
    behindGoal
      ? `Sizda ${params.activeGoals.length} ta faol maqsad bor. “${topGoal.title}” (${Math.round(topGoal.progress_percent)}%) yaxshi ketyapti, “${behindGoal.title}” esa biroz diqqat talab qilmoqda.`
      : `Sizda ${params.activeGoals.length} ta faol maqsad bor va bugun ${params.todayCompleted}/${params.todayTotal} vazifa bajarilgan. “${topGoal.title}” ${Math.round(topGoal.progress_percent)}% ga yetdi.`;

  const actionItems: string[] = [];
  if (params.remainingTaskTitles[0]) {
    actionItems.push(`Avvalo “${params.remainingTaskTitles[0]}” vazifasini yakunlang.`);
  }
  if (behindGoal) {
    actionItems.push(`“${behindGoal.title}” uchun bugun kichik bo‘lsa ham progress qayd eting.`);
  }
  if (actionItems.length < 2) {
    actionItems.push('Kechqurun bugungi natijangizni qayd etib, ertangi rejangizni ko‘zdan kechiring.');
  }

  return {
    headline,
    summary,
    action_items: actionItems.slice(0, 3),
    encouragement:
      params.streakDays > 0
        ? `${params.streakDays} kunlik izchillik — ajoyib intizom belgisi!`
        : 'Kichik kunlik qadamlar katta natijaga olib keladi!',
    generated_at: params.nowIso,
    ai_powered: false,
    model: null,
  };
}

export async function generateAiCoachAdvice(params: {
  db: D1Database;
  user: Pick<UserPublic, 'id' | 'first_name' | 'timezone' | 'language_code'>;
  focus?: AiCoachFocus;
  geminiClient: GeminiClient | null;
  now?: Date;
}): Promise<AiCoachResponse> {
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const todayDate = getLocalDate(now, params.user.timezone);
  const focus = params.focus ?? 'daily';

  const [stats, todayData, goalRows] = await Promise.all([
    buildStatsOverview(params.db, params.user, '7d', now),
    buildTodayTasksResponse(params.db, params.user, { date: todayDate, now }),
    createGoalRepository(params.db).listAllNonArchivedForUser(params.user.id),
  ]);

  const activeGoals = goalRows
    .map(toPublicGoal)
    .filter((g) => g.status === 'active')
    .slice(0, 8)
    .map((goal) => {
      const m = computeGoalMetrics({ goal, asOfDate: todayDate });
      return {
        title: goal.title,
        goal_type: goal.goal_type,
        current_value: goal.current_value,
        target_value: goal.target_value,
        unit: goal.unit,
        progress_percent: m.progress_percent,
        pace_status: m.pace_status,
        days_remaining: m.days_remaining,
      };
    });

  const remainingTaskTitles = todayData.items
    .filter((item) => item.today_check_ins.length === 0)
    .map((item) => item.title)
    .slice(0, 5);

  const fallback = buildDeterministicCoach({
    firstName: params.user.first_name,
    activeGoals,
    todayCompleted: todayData.summary.completed,
    todayTotal: todayData.summary.total,
    remainingTaskTitles,
    streakDays: stats.streak.current_days,
    nowIso,
  });

  if (!params.geminiClient) return fallback;

  const contextPayload = {
    user_name: params.user.first_name,
    date: todayDate,
    focus,
    streak_days: stats.streak.current_days,
    longest_streak: stats.streak.longest_days,
    today_completed: todayData.summary.completed,
    today_total: todayData.summary.total,
    remaining_tasks: remainingTaskTitles,
    active_goals: activeGoals,
    completed_goals_count: stats.completed_goals_count,
  };

  try {
    const res = await params.geminiClient.generateJson<RawCoachOutput>({
      systemInstruction: [
        'Sen GOALY AI shaxsiy samaradorlik murabbiyisiz. Faqat o‘zbek tilida qisqa, samimiy, amaliy tahlil yoz.',
        'Faqat berilgan JSON ma’lumotlarga tayan — yo‘q maqsad yoki raqam o‘ylab topma.',
        'Vazn (weight) maqsadi bo‘lsa, tibbiy yoki dieta maslahati BERMA; faqat kuzatuv izchilligi haqida yoz.',
        'headline: max 70 belgi; summary: 2 qisqa gap; action_items: 2-3 ta aniq amaliy qadam; encouragement: 1 qisqa ilhomlantiruvchi gap.',
      ].join('\n'),
      input: `Foydalanuvchi real holati:\n${JSON.stringify(contextPayload)}`,
      schema: COACH_RESPONSE_SCHEMA,
      temperature: 0.45,
      maxOutputTokens: 700,
    });

    const data = res.data;
    const headline = typeof data.headline === 'string' ? data.headline.trim().slice(0, 100) : '';
    const summary = typeof data.summary === 'string' ? data.summary.trim().slice(0, 420) : '';
    const items = Array.isArray(data.action_items)
      ? data.action_items
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => item.trim().slice(0, 180))
          .slice(0, 3)
      : [];
    const encouragement =
      typeof data.encouragement === 'string' ? data.encouragement.trim().slice(0, 200) : '';

    if (!headline || !summary || items.length === 0) return fallback;

    return {
      headline,
      summary,
      action_items: items,
      encouragement: encouragement || fallback.encouragement,
      generated_at: nowIso,
      ai_powered: true,
      model: res.model,
    };
  } catch (err) {
    console.error(
      JSON.stringify({
        message: 'gemini_coach_fallback',
        error: err instanceof Error ? err.name : 'UnknownError',
      }),
    );
    return fallback;
  }
}
