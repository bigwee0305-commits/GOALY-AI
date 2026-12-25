import type {
  DailyStatsPoint,
  GoalHorizon,
  GoalSummary,
  GoalVisualTheme,
  StatsOverviewResponse,
  StatsRange,
} from '@goaly/shared';
import {
  GOAL_HORIZON_LABELS,
  GOAL_HORIZON_LIST,
  inferGoalHorizon,
  inferGoalVisualTheme,
} from '../catalog/plan-catalog.js';

export const STATISTICS_PERIODS: ReadonlyArray<{ value: StatsRange; label: string }> = [
  { value: '7d', label: '7 kun' },
  { value: '30d', label: '30 kun' },
  { value: '90d', label: '90 kun' },
];

export type StatisticsViewState = 'loading' | 'error' | 'empty' | 'ready';

export function getStatisticsViewState(
  loading: boolean,
  error: string,
  stats: StatsOverviewResponse | null,
  goals: readonly GoalSummary[],
): StatisticsViewState {
  if (loading) return 'loading';
  if (error || !stats) return 'error';
  const activity = stats.daily_series.reduce(
    (sum, item) => sum + item.completed_tasks + item.partial_tasks + item.skipped_tasks,
    0,
  );
  return activity === 0 && goals.length === 0 ? 'empty' : 'ready';
}

export function formatPercent(value: number): string {
  return `${new Intl.NumberFormat('uz-UZ', { maximumFractionDigits: 1 }).format(value)}%`;
}

export function getDailyActivityTotal(stats: StatsOverviewResponse): number {
  return stats.daily_series.reduce(
    (sum, item) => sum + item.completed_tasks + item.partial_tasks + item.skipped_tasks,
    0,
  );
}

export function getDailyActivityMaximum(stats: StatsOverviewResponse): number {
  return Math.max(
    1,
    ...stats.daily_series.map(
      (item) => item.completed_tasks + item.partial_tasks + item.skipped_tasks,
    ),
  );
}

/* -------------------------------------------------------------------------- */
/* Deep Analytics & Error/Drop-Off Diagnostics Engine                         */
/* -------------------------------------------------------------------------- */

const WEEKDAYS_UZ_SHORT = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'] as const;
const WEEKDAYS_UZ_FULL = [
  'Dushanba',
  'Seshanba',
  'Chorshanba',
  'Payshanba',
  'Juma',
  'Shanba',
  'Yakshanba',
] as const;

const THEME_BALANCE_LABELS: Record<GoalVisualTheme, string> = {
  water: 'Suv',
  prayer: 'Ibodat',
  savings: 'Moliya',
  book: 'Kitob',
  running: 'Yugurish',
  fitness: 'Sport',
  language: 'Tillar',
  coding: 'IT & Biznes',
  habit: 'Intizom',
  family: 'Oila',
  health: 'Sog‘liq',
  vision: 'Oliy orzu',
};

export interface WeekdayStat {
  isoWeekday: number; // 1 = Mon .. 7 = Sun
  shortLabel: string;
  fullLabel: string;
  daysCount: number;
  completed: number;
  partial: number;
  skipped: number;
  totalActions: number;
  avgScore: number;
  zeroDays: number;
}

export interface HorizonStat {
  horizon: GoalHorizon;
  label: string;
  count: number;
  avgProgress: number;
  behindCount: number;
}

export interface ThemeBalanceStat {
  theme: GoalVisualTheme;
  label: string;
  count: number;
  avgProgress: number;
}

export interface HeatmapCell {
  date: string;
  dayOfMonth: string;
  weekdayShort: string;
  weekdayFull: string;
  completed: number;
  partial: number;
  skipped: number;
  total: number;
  level: 0 | 1 | 2 | 3 | 4;
  onlySkipped: boolean;
  gradeLabel: string;
}

export interface RiskGoalItem {
  goal: GoalSummary;
  reason: string;
  severity: 'high' | 'medium';
}

export interface AchievementBadge {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  progressLabel: string;
}

export interface ErrorDiagnostics {
  zeroActivityDays: number;
  zeroActivityPercent: number;
  skippedCount: number;
  partialCount: number;
  longestZeroGapDays: number;
  weakestDay: WeekdayStat | null;
  strongestDay: WeekdayStat | null;
  atRiskGoals: RiskGoalItem[];
  potentialScoreGain: number;
  correctiveTips: string[];
}

export interface DisciplineRank {
  score: number;
  label: string;
  tone: 'legend' | 'pro' | 'strong' | 'rising' | 'starter';
  consistencyScore: number;
  qualityScore: number;
  streakScore: number;
  paceScore: number;
}

export interface FullAnalyticsReport {
  totalDays: number;
  activeDays: number;
  consistencyRate: number;
  totalCompleted: number;
  totalPartial: number;
  totalSkipped: number;
  totalActions: number;
  qualityRate: number;
  avgActionsPerDay: number;
  avgGoalProgress: number;
  trendDeltaPercent: number | null;
  rank: DisciplineRank;
  weekdays: WeekdayStat[];
  horizons: HorizonStat[];
  themeBalance: ThemeBalanceStat[];
  heatmap: HeatmapCell[];
  diagnostics: ErrorDiagnostics;
  achievements: AchievementBadge[];
}

function getIsoWeekday(isoDate: string): number {
  const d = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return 1;
  const jsDay = d.getUTCDay(); // 0 = Sun .. 6 = Sat
  return jsDay === 0 ? 7 : jsDay;
}

function clamp100(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function computeRankMeta(score: number): Pick<DisciplineRank, 'label' | 'tone'> {
  if (score >= 90) return { label: 'Afsona', tone: 'legend' };
  if (score >= 75) return { label: 'Temir intizom', tone: 'pro' };
  if (score >= 55) return { label: 'Barqaror o‘sish', tone: 'strong' };
  if (score >= 35) return { label: 'Ko‘tarilishda', tone: 'rising' };
  return { label: 'Yangi start', tone: 'starter' };
}

function dayScore(day: DailyStatsPoint): number {
  return day.completed_tasks + day.partial_tasks * 0.5;
}

export function buildFullAnalyticsReport(
  stats: StatsOverviewResponse,
  goals: readonly GoalSummary[],
): FullAnalyticsReport {
  const series = stats.daily_series;
  const totalDays = Math.max(1, series.length);

  let totalCompleted = 0;
  let totalPartial = 0;
  let totalSkipped = 0;
  let activeDays = 0;
  let zeroActivityDays = 0;
  let currentZeroGap = 0;
  let longestZeroGapDays = 0;

  // Weekday accumulators (1..7)
  const weekdayBuckets = Array.from({ length: 7 }, (_, i) => ({
    isoWeekday: i + 1,
    shortLabel: WEEKDAYS_UZ_SHORT[i]!,
    fullLabel: WEEKDAYS_UZ_FULL[i]!,
    daysCount: 0,
    completed: 0,
    partial: 0,
    skipped: 0,
    totalActions: 0,
    scoreSum: 0,
    zeroDays: 0,
  }));

  const maxDayPositive = Math.max(
    1,
    ...series.map((d) => d.completed_tasks + d.partial_tasks),
  );

  const heatmap: HeatmapCell[] = series.map((day) => {
    totalCompleted += day.completed_tasks;
    totalPartial += day.partial_tasks;
    totalSkipped += day.skipped_tasks;

    const total = day.completed_tasks + day.partial_tasks + day.skipped_tasks;
    const positive = day.completed_tasks + day.partial_tasks;
    const onlySkipped = positive === 0 && day.skipped_tasks > 0;

    if (positive > 0) {
      activeDays += 1;
      currentZeroGap = 0;
    } else {
      zeroActivityDays += 1;
      currentZeroGap += 1;
      if (currentZeroGap > longestZeroGapDays) longestZeroGapDays = currentZeroGap;
    }

    const wd = getIsoWeekday(day.date);
    const bucket = weekdayBuckets[wd - 1]!;
    bucket.daysCount += 1;
    bucket.completed += day.completed_tasks;
    bucket.partial += day.partial_tasks;
    bucket.skipped += day.skipped_tasks;
    bucket.totalActions += total;
    bucket.scoreSum += dayScore(day);
    if (positive === 0) bucket.zeroDays += 1;

    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (positive > 0) {
      const ratio = positive / maxDayPositive;
      if (ratio >= 0.85) level = 4;
      else if (ratio >= 0.55) level = 3;
      else if (ratio >= 0.25) level = 2;
      else level = 1;
    }

    const gradeLabel =
      positive === 0
        ? onlySkipped
          ? 'O‘tkazib yuborilgan'
          : 'Bo‘sh kun'
        : day.skipped_tasks === 0 && day.partial_tasks === 0
          ? 'A’lo kun'
          : 'Faol kun';

    return {
      date: day.date,
      dayOfMonth: String(Number(day.date.slice(8, 10)) || ''),
      weekdayShort: WEEKDAYS_UZ_SHORT[wd - 1]!,
      weekdayFull: WEEKDAYS_UZ_FULL[wd - 1]!,
      completed: day.completed_tasks,
      partial: day.partial_tasks,
      skipped: day.skipped_tasks,
      total,
      level,
      onlySkipped,
      gradeLabel,
    };
  });

  const totalActions = totalCompleted + totalPartial + totalSkipped;
  const consistencyRate = clamp100((activeDays / totalDays) * 100);
  const qualityRate =
    totalActions > 0
      ? clamp100(((totalCompleted + totalPartial * 0.5) / totalActions) * 100)
      : 0;
  const avgActionsPerDay = Math.round((totalActions / totalDays) * 10) / 10;

  // Trend delta: compare second half of window vs first half
  let trendDeltaPercent: number | null = null;
  if (series.length >= 6) {
    const mid = Math.floor(series.length / 2);
    const firstHalf = series.slice(0, mid);
    const secondHalf = series.slice(mid);
    const firstAvg =
      firstHalf.reduce((sum, d) => sum + dayScore(d), 0) / Math.max(1, firstHalf.length);
    const secondAvg =
      secondHalf.reduce((sum, d) => sum + dayScore(d), 0) / Math.max(1, secondHalf.length);
    if (firstAvg > 0) {
      trendDeltaPercent = Math.round(((secondAvg - firstAvg) / firstAvg) * 100);
    } else if (secondAvg > 0) {
      trendDeltaPercent = 100;
    } else {
      trendDeltaPercent = 0;
    }
  }

  // Weekdays final
  const weekdays: WeekdayStat[] = weekdayBuckets.map((b) => ({
    isoWeekday: b.isoWeekday,
    shortLabel: b.shortLabel,
    fullLabel: b.fullLabel,
    daysCount: b.daysCount,
    completed: b.completed,
    partial: b.partial,
    skipped: b.skipped,
    totalActions: b.totalActions,
    avgScore: b.daysCount > 0 ? Math.round((b.scoreSum / b.daysCount) * 10) / 10 : 0,
    zeroDays: b.zeroDays,
  }));

  const observedWeekdays = weekdays.filter((w) => w.daysCount > 0);
  const strongestDay =
    observedWeekdays.length > 0
      ? observedWeekdays.reduce((best, cur) => (cur.avgScore > best.avgScore ? cur : best))
      : null;
  const weakestDay =
    observedWeekdays.length > 1
      ? observedWeekdays.reduce((worst, cur) => (cur.avgScore < worst.avgScore ? cur : worst))
      : null;

  // Goals analysis
  const activeGoals = goals.filter((g) => g.status === 'active');
  const avgGoalProgress =
    activeGoals.length > 0
      ? clamp100(
          activeGoals.reduce((sum, g) => sum + g.progress_percent, 0) / activeGoals.length,
        )
      : goals.length > 0
        ? clamp100(goals.reduce((sum, g) => sum + g.progress_percent, 0) / goals.length)
        : 0;

  // 5 Horizons breakdown
  const horizons: HorizonStat[] = GOAL_HORIZON_LIST.map((h) => {
    const matching = activeGoals.filter((g) => inferGoalHorizon(g) === h.id);
    const avgProgress =
      matching.length > 0
        ? clamp100(matching.reduce((s, g) => s + g.progress_percent, 0) / matching.length)
        : 0;
    const behindCount = matching.filter((g) => g.pace_status === 'behind').length;
    return {
      horizon: h.id,
      label: GOAL_HORIZON_LABELS[h.id],
      count: matching.length,
      avgProgress,
      behindCount,
    };
  });

  // Theme / Life Balance breakdown
  const themeMap = new Map<GoalVisualTheme, { count: number; sum: number }>();
  for (const goal of activeGoals.length > 0 ? activeGoals : goals) {
    const theme = inferGoalVisualTheme(goal);
    const entry = themeMap.get(theme) ?? { count: 0, sum: 0 };
    entry.count += 1;
    entry.sum += goal.progress_percent;
    themeMap.set(theme, entry);
  }
  const themeBalance: ThemeBalanceStat[] = Array.from(themeMap.entries())
    .map(([theme, data]) => ({
      theme,
      label: THEME_BALANCE_LABELS[theme],
      count: data.count,
      avgProgress: clamp100(data.sum / data.count),
    }))
    .sort((a, b) => b.avgProgress - a.avgProgress);

  // Discipline Score (0..100)
  const consistencyScore = consistencyRate;
  const qualityScore = totalActions > 0 ? qualityRate : 50;
  const streakScore = clamp100((Math.min(stats.streak.current_days, 14) / 14) * 100);
  const paceTotal =
    stats.goals_pace_breakdown.ahead +
    stats.goals_pace_breakdown.on_track +
    stats.goals_pace_breakdown.behind;
  const paceScore =
    paceTotal > 0
      ? clamp100(
          ((stats.goals_pace_breakdown.ahead * 100 +
            stats.goals_pace_breakdown.on_track * 80 +
            stats.goals_pace_breakdown.behind * 35) /
            paceTotal),
        )
      : avgGoalProgress;

  const totalScore = clamp100(
    consistencyScore * 0.35 + qualityScore * 0.25 + streakScore * 0.2 + paceScore * 0.2,
  );
  const rankMeta = computeRankMeta(totalScore);

  // Error & Drop-off Diagnostics
  const atRiskGoals: RiskGoalItem[] = [];
  for (const goal of activeGoals) {
    if (goal.pace_status === 'behind') {
      atRiskGoals.push({
        goal,
        severity: goal.days_remaining <= 10 ? 'high' : 'medium',
        reason:
          goal.days_remaining <= 10
            ? `Rejadan ortda · muddatga atigi ${goal.days_remaining} kun qoldi (${Math.round(goal.progress_percent)}%)`
            : `Rejadan ortda · hozircha ${Math.round(goal.progress_percent)}% bajarilgan`,
      });
    } else if (goal.days_remaining <= 7 && goal.progress_percent < 80) {
      atRiskGoals.push({
        goal,
        severity: 'high',
        reason: `Muddat yaqin (${goal.days_remaining} kun) · yana ${100 - Math.round(goal.progress_percent)}% qoldi`,
      });
    }
  }
  atRiskGoals.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'high' ? -1 : 1));

  // Potential score gain if skipped/partial became full done
  const idealQualityScore = totalActions > 0 ? 100 : qualityScore;
  const idealTotalScore = clamp100(
    consistencyScore * 0.35 + idealQualityScore * 0.25 + streakScore * 0.2 + paceScore * 0.2,
  );
  const potentialScoreGain = Math.max(0, idealTotalScore - totalScore);

  const correctiveTips: string[] = [];
  if (weakestDay && strongestDay && weakestDay.isoWeekday !== strongestDay.isoWeekday) {
    correctiveTips.push(
      `${weakestDay.fullLabel} kunlari eng past faollik (${weakestDay.avgScore} o‘rtacha). Shu kun uchun vazifalarni yengilroq yoki ertalabga rejalashtiring.`,
    );
  }
  if (totalSkipped > 0) {
    correctiveTips.push(
      `${totalSkipped} ta qayd o‘tkazib yuborilgan. “Hech yo‘q 5 daqiqa” qoidasi bilan bo‘sh kunlarni oldini oling.`,
    );
  }
  if (longestZeroGapDays >= 2) {
    correctiveTips.push(
      `Eng uzun uzilish ${longestZeroGapDays} kun bo‘lgan — “2 kun ketma-ket uzmaslik” qoidasini yoqish seriyani saqlab qoladi.`,
    );
  }
  if (atRiskGoals.length > 0) {
    correctiveTips.push(
      `“${atRiskGoals[0]!.goal.title}” diqqat talab qilmoqda — bugun birinchi kichik qadamni aynan shundan boshlang.`,
    );
  }
  if (correctiveTips.length === 0) {
    correctiveTips.push(
      'Xatolik va uzilishlar deyarli yo‘q! Hozirgi barqaror sur’atingizni saqlab, yangi yuqori marra qo‘yishingiz mumkin.',
    );
  }

  const zeroActivityPercent = clamp100((zeroActivityDays / totalDays) * 100);

  // Gamified Achievements (100% real data)
  const achievements: AchievementBadge[] = [
    {
      id: 'streak-3',
      title: '3 kunlik uchqun',
      description: '3 kun ketma-ket faol bo‘lish',
      unlocked: stats.streak.longest_days >= 3,
      progressLabel: `${Math.min(stats.streak.longest_days, 3)}/3 kun`,
    },
    {
      id: 'streak-7',
      title: 'Haftalik temir zanjir',
      description: '7 kun uzluksiz seriya',
      unlocked: stats.streak.longest_days >= 7,
      progressLabel: `${Math.min(stats.streak.longest_days, 7)}/7 kun`,
    },
    {
      id: 'streak-14',
      title: '14 kunlik chempion',
      description: '2 hafta ketma-ket intizom',
      unlocked: stats.streak.longest_days >= 14,
      progressLabel: `${Math.min(stats.streak.longest_days, 14)}/14 kun`,
    },
    {
      id: 'quality-80',
      title: 'Yuqori aniqlik',
      description: '80%+ to‘liq bajarilish sifati',
      unlocked: totalActions >= 5 && qualityRate >= 80,
      progressLabel: `${qualityRate}%`,
    },
    {
      id: 'completed-1',
      title: 'Birinchi marra',
      description: 'Kamida 1 ta maqsadni yakunlash',
      unlocked: stats.completed_goals_count >= 1,
      progressLabel: `${stats.completed_goals_count} ta`,
    },
    {
      id: 'actions-30',
      title: '30+ harakat ustasi',
      description: 'Tanlangan davrda 30 ta bajarilgan qayd',
      unlocked: totalCompleted >= 30,
      progressLabel: `${Math.min(totalCompleted, 30)}/30`,
    },
  ];

  return {
    totalDays,
    activeDays,
    consistencyRate,
    totalCompleted,
    totalPartial,
    totalSkipped,
    totalActions,
    qualityRate,
    avgActionsPerDay,
    avgGoalProgress,
    trendDeltaPercent,
    rank: {
      score: totalScore,
      label: rankMeta.label,
      tone: rankMeta.tone,
      consistencyScore,
      qualityScore,
      streakScore,
      paceScore,
    },
    weekdays,
    horizons,
    themeBalance,
    heatmap,
    diagnostics: {
      zeroActivityDays,
      zeroActivityPercent,
      skippedCount: totalSkipped,
      partialCount: totalPartial,
      longestZeroGapDays,
      weakestDay,
      strongestDay,
      atRiskGoals,
      potentialScoreGain,
      correctiveTips,
    },
    achievements,
  };
}
