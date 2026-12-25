import { computeGoalMetrics, computeStreak } from '../domain/progress.js';
import { addDays, enumerateDates, getLocalDate } from '../domain/timezone.js';
import { assertCoreValid as assertValid } from '../errors-core.js';
import { validateStatsOverviewQuery } from '../validation.js';

const RANGE_TO_DAYS = Object.freeze({
  '7d': 7,
  '30d': 30,
  '90d': 90,
});

export function createStatsService({ repos, taskService, clock }) {
  return {
    async getOverview(user, queryInput = {}) {
      const { range } = assertValid(validateStatsOverviewQuery(queryInput));
      const days = RANGE_TO_DAYS[range];
      const todayDate = getLocalDate(clock.now(), user.timezone);
      const startDate = addDays(todayDate, -(days - 1));

      const [goals, allCheckIns, todayData] = await Promise.all([
        repos.goals.listAllNonArchivedForUser(user.id),
        repos.checkIns.listAllActiveByUser(user.id),
        taskService.getTodayTasks(user, { date: todayDate }),
      ]);

      let activeGoalsCount = 0;
      let completedGoalsCount = 0;
      const paceBreakdown = { ahead: 0, on_track: 0, behind: 0 };

      for (const goal of goals) {
        if (goal.status === 'active') {
          activeGoalsCount += 1;
          const metrics = computeGoalMetrics({ goal, asOfDate: todayDate });
          paceBreakdown[metrics.pace_status] += 1;
        } else if (goal.status === 'completed') {
          completedGoalsCount += 1;
        }
      }

      const streak = computeStreak(allCheckIns, todayDate);

      const seriesMap = new Map();
      for (const date of enumerateDates(startDate, todayDate)) {
        seriesMap.set(date, {
          date,
          completed_tasks: 0,
          partial_tasks: 0,
          skipped_tasks: 0,
        });
      }

      for (const ci of allCheckIns) {
        const point = seriesMap.get(ci.occurred_on);
        if (!point) continue;
        if (ci.status === 'done') point.completed_tasks += 1;
        else if (ci.status === 'partial') point.partial_tasks += 1;
        else if (ci.status === 'skipped') point.skipped_tasks += 1;
      }

      const todayTotal = todayData.summary.total;
      const todayCompleted = todayData.summary.completed;
      const completionRate =
        todayTotal > 0 ? Math.round((todayCompleted / todayTotal) * 10000) / 100 : 0;

      return {
        timezone: user.timezone,
        active_goals_count: activeGoalsCount,
        completed_goals_count: completedGoalsCount,
        today: {
          completed: todayCompleted,
          total: todayTotal,
          completion_rate: completionRate,
        },
        streak,
        goals_pace_breakdown: paceBreakdown,
        daily_series: Array.from(seriesMap.values()),
      };
    },
  };
}
