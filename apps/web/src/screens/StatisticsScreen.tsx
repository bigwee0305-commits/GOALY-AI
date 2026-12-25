import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { GoalStatus, GoalSummary, PaceStatus, StatsOverviewResponse, StatsRange } from '@goaly/shared';
import { isDemoMode, type ApiMode } from '../api/client.js';
import { getUserFacingErrorMessage } from '../api/errors.js';
import { api } from '../api/index.js';
import {
  ChartBarIcon,
  CheckCircleIcon,
  FlameIcon,
  GoalCategoryIcon,
  TargetIcon,
  TrophyIcon,
} from '../components/icons.js';
import { Badge, Button, clampProgress, DemoLabel, EmptyState, Skeleton, StatusBanner } from '../components/ui.js';
import { GOAL_TYPE_ACCENTS } from './home-model.js';
import {
  formatPercent,
  getDailyActivityMaximum,
  getDailyActivityTotal,
  getStatisticsViewState,
  STATISTICS_PERIODS,
} from './statistics-model.js';

function cssVar(name: string, value: string | number): CSSProperties {
  return { [name]: value } as CSSProperties;
}

function errorMessage(error: unknown) {
  return getUserFacingErrorMessage(error, 'Statistikani yuklab bo‘lmadi. Qayta urinib ko‘ring.');
}

function goalStatusLabel(status: GoalStatus) {
  switch (status) {
    case 'active':
      return 'Faol';
    case 'paused':
      return 'To‘xtatilgan';
    case 'completed':
      return 'Yakunlangan';
    case 'archived':
      return 'Arxivlangan';
  }
}

function paceLabel(status: PaceStatus) {
  switch (status) {
    case 'ahead':
      return 'Rejadan oldinda';
    case 'on_track':
      return 'Reja bo‘yicha';
    case 'behind':
      return 'Rejadan ortda';
  }
}

function DailyTrend({ stats }: { stats: StatsOverviewResponse }) {
  const maximum = getDailyActivityMaximum(stats);
  const total = getDailyActivityTotal(stats);
  const totalCompleted = stats.daily_series.reduce((sum, day) => sum + day.completed_tasks, 0);
  const totalPartial = stats.daily_series.reduce((sum, day) => sum + day.partial_tasks, 0);
  const totalSkipped = stats.daily_series.reduce((sum, day) => sum + day.skipped_tasks, 0);

  return (
    <section className="goaly-card">
      <div className="goaly-card-heading">
        <div>
          <h2>Kunlik faollik</h2>
          <p className="mt-1 text-xs text-[var(--goaly-muted)]">
            Qayd turlari kunlar bo‘yicha alohida ko‘rsatilgan
          </p>
        </div>
        <div aria-label="Grafik izohi" className="goaly-chart-legend mb-0">
          <span className="goaly-chart-legend-item">
            <i aria-hidden="true" className="goaly-legend-dot completed" />
            Bajarildi
          </span>
          <span className="goaly-chart-legend-item">
            <i aria-hidden="true" className="goaly-legend-dot partial" />
            Qisman
          </span>
          <span className="goaly-chart-legend-item">
            <i aria-hidden="true" className="goaly-legend-dot skipped" />
            O‘tkazildi
          </span>
        </div>
      </div>

      {total === 0 ? (
        <EmptyState
          compact
          description="Tanlangan davrda progress qaydlari yo‘q."
          title="Faollik topilmadi"
        />
      ) : (
        <div aria-label="Tanlangan davrdagi kunlik check-inlar" className="mt-4 overflow-x-auto pb-2" role="img">
          <div className="flex min-w-max items-end gap-1.5 border-b border-[var(--goaly-border)] px-1 pb-1">
            {stats.daily_series.map((day) => {
              const count = day.completed_tasks + day.partial_tasks + day.skipped_tasks;
              const height = count > 0 ? Math.max(10, Math.round((count / maximum) * 124)) : 4;
              return (
                <div
                  className="flex w-4 flex-col justify-end"
                  key={day.date}
                  style={{ height: '132px' }}
                  title={`${day.date}: ${day.completed_tasks} bajarildi, ${day.partial_tasks} qisman, ${day.skipped_tasks} o‘tkazildi`}
                >
                  {count === 0 ? (
                    <span className="h-1 w-full rounded-full bg-[var(--goaly-border)]" />
                  ) : (
                    <div
                      className="flex w-full flex-col justify-end overflow-hidden rounded-t-md"
                      style={{ height: `${height}px` }}
                    >
                      {day.skipped_tasks > 0 && (
                        <span
                          className="goaly-chart-seg-skipped"
                          style={{ flexGrow: day.skipped_tasks }}
                        />
                      )}
                      {day.partial_tasks > 0 && (
                        <span
                          className="goaly-chart-seg-partial"
                          style={{ flexGrow: day.partial_tasks }}
                        />
                      )}
                      {day.completed_tasks > 0 && (
                        <span
                          className="goaly-chart-seg-completed"
                          style={{ flexGrow: day.completed_tasks }}
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex justify-between text-[11px] font-medium text-[var(--goaly-muted)]">
            <span>{stats.daily_series[0]?.date}</span>
            <span>{stats.daily_series.at(-1)?.date}</span>
          </div>
        </div>
      )}

      <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[var(--goaly-border)] pt-4 text-center">
        <div>
          <p className="text-lg font-extrabold tabular-nums text-[var(--goaly-orange)]">
            {totalCompleted}
          </p>
          <p className="text-xs text-[var(--goaly-muted)]">Bajarildi</p>
        </div>
        <div>
          <p className="text-lg font-extrabold tabular-nums text-[var(--goaly-cyan)]">
            {totalPartial}
          </p>
          <p className="text-xs text-[var(--goaly-muted)]">Qisman</p>
        </div>
        <div>
          <p className="text-lg font-extrabold tabular-nums text-[var(--goaly-text-secondary)]">
            {totalSkipped}
          </p>
          <p className="text-xs text-[var(--goaly-muted)]">O‘tkazildi</p>
        </div>
      </div>
    </section>
  );
}

function GoalProgress({ goals }: { goals: GoalSummary[] }) {
  return (
    <section className="goaly-card">
      <h2 className="goaly-card-title">Maqsadlar bo‘yicha progress</h2>
      {goals.length ? (
        <ul className="space-y-4">
          {goals.map((goal) => {
            const accent = GOAL_TYPE_ACCENTS[goal.goal_type];
            const pct = clampProgress(goal.progress_percent);
            return (
              <li
                className="border-t border-[var(--goaly-border)] pt-4 first:border-0 first:pt-0"
                key={goal.id}
              >
                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className={`goaly-category-icon ${accent} shrink-0`}>
                    <GoalCategoryIcon type={goal.goal_type} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-bold text-[var(--goaly-text)]">
                      {goal.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--goaly-muted)]">
                      {goalStatusLabel(goal.status)} · {paceLabel(goal.pace_status)}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-extrabold tabular-nums text-[var(--goaly-text)]">
                    {formatPercent(goal.progress_percent)}
                  </span>
                </div>
                <div className="mt-2.5">
                  <div
                    aria-label={`${goal.title} progressi`}
                    aria-valuemax={100}
                    aria-valuemin={0}
                    aria-valuenow={pct}
                    className="goaly-progress-track"
                    role="progressbar"
                  >
                    <div
                      className={`goaly-progress-fill ${accent}`}
                      style={cssVar('--progress', `${pct}%`)}
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-[var(--goaly-muted)]">Hozircha maqsadlar yo‘q.</p>
      )}
    </section>
  );
}

export function StatisticsScreen({ mode }: { mode: ApiMode }) {
  const [range, setRange] = useState<StatsRange>('30d');
  const [stats, setStats] = useState<StatsOverviewResponse | null>(null);
  const [goals, setGoals] = useState<GoalSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  const mounted = useRef(true);
  const lastStartedRequest = useRef('');
  const requestSequence = useRef(0);

  useEffect(() => {
    mounted.current = true;
    const requestKey = `${range}:${retryCount}`;
    if (lastStartedRequest.current === requestKey) {
      return () => {
        mounted.current = false;
      };
    }
    lastStartedRequest.current = requestKey;
    const request = ++requestSequence.current;
    setLoading(true);
    setError('');
    void Promise.all([api.getStats({ range }), api.listGoals({ limit: 50 })])
      .then(([statsResult, goalsResult]) => {
        if (!mounted.current || request !== requestSequence.current) return;
        setStats(statsResult);
        setGoals(goalsResult.items);
      })
      .catch((reason: unknown) => {
        if (mounted.current && request === requestSequence.current) setError(errorMessage(reason));
      })
      .finally(() => {
        if (mounted.current && request === requestSequence.current) setLoading(false);
      });
    return () => {
      mounted.current = false;
    };
  }, [range, retryCount]);

  const viewState = getStatisticsViewState(loading, error, stats, goals);

  return (
    <div className="space-y-5">
      <section className="goaly-page-banner">
        <div>
          <p className="goaly-page-banner-eyebrow">Natijalar tahlili</p>
          <h1>Statistika</h1>
          <p>Maqsadlaringiz, kunlik izchillik va umumiy sur’at bo‘yicha batafsil ko‘rinish.</p>
          {isDemoMode(mode) && (
            <div className="mt-3">
              <DemoLabel>Demo rejimi — jonli statistika</DemoLabel>
            </div>
          )}
        </div>

        <div aria-label="Statistika davri" className="goaly-pills-bar" role="group">
          {STATISTICS_PERIODS.map((period) => (
            <button
              aria-pressed={range === period.value}
              className={`goaly-pill-tab ${range === period.value ? 'active' : ''}`}
              key={period.value}
              onClick={() => setRange(period.value)}
              type="button"
            >
              {period.label}
            </button>
          ))}
        </div>
      </section>

      {viewState === 'loading' && (
        <div aria-label="Statistika yuklanmoqda" className="space-y-4" role="status">
          <div className="goaly-kpi-grid">
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
          <Skeleton className="h-60" />
        </div>
      )}

      {viewState === 'error' && (
        <div className="goaly-card">
          <StatusBanner title="Statistikani yuklab bo‘lmadi" tone="danger">
            {error}
          </StatusBanner>
          <Button
            className="mt-4"
            onClick={() => setRetryCount((count) => count + 1)}
            variant="secondary"
          >
            Qayta urinish
          </Button>
        </div>
      )}

      {viewState === 'empty' && (
        <div className="goaly-card">
          <EmptyState
            description="Maqsad yoki progress qaydlari paydo bo‘lgach natijalar shu yerda ko‘rsatiladi."
            icon={<ChartBarIcon />}
            title="Statistika uchun ma’lumot yo‘q"
          />
        </div>
      )}

      {viewState === 'ready' && stats && (
        <>
          <div className="goaly-kpi-grid">
            <div className="goaly-kpi-card goaly-kpi-apricot">
              <span aria-hidden="true" className="goaly-stat-icon orange">
                <FlameIcon className="size-5" />
              </span>
              <div>
                <p className="goaly-kpi-label">Joriy seriya</p>
                <p className="goaly-kpi-value">{stats.streak.current_days} kun</p>
                <p className="goaly-kpi-note">Eng uzun: {stats.streak.longest_days} kun</p>
              </div>
            </div>

            <div className="goaly-kpi-card goaly-kpi-mint">
              <span aria-hidden="true" className="goaly-stat-icon cyan">
                <CheckCircleIcon className="size-5" />
              </span>
              <div>
                <p className="goaly-kpi-label">Bugungi natija</p>
                <p className="goaly-kpi-value">{formatPercent(stats.today.completion_rate)}</p>
                <p className="goaly-kpi-note">
                  {stats.today.completed} / {stats.today.total} vazifa
                </p>
              </div>
            </div>

            <div className="goaly-kpi-card goaly-kpi-lilac">
              <span aria-hidden="true" className="goaly-stat-icon purple">
                <TargetIcon className="size-5" />
              </span>
              <div>
                <p className="goaly-kpi-label">Faol maqsadlar</p>
                <p className="goaly-kpi-value">{stats.active_goals_count}</p>
              </div>
            </div>

            <div className="goaly-kpi-card">
              <span aria-hidden="true" className="goaly-stat-icon purple">
                <TrophyIcon className="size-5" />
              </span>
              <div>
                <p className="goaly-kpi-label">Yakunlangan</p>
                <p className="goaly-kpi-value">{stats.completed_goals_count}</p>
              </div>
            </div>
          </div>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(19rem,0.85fr)]">
            <DailyTrend stats={stats} />
            <GoalProgress goals={goals} />
          </div>

          <section className="goaly-card">
            <div className="goaly-card-heading">
              <h2>Maqsadlar sur’ati va izchillik</h2>
              <Badge tone="neutral">{stats.timezone}</Badge>
            </div>

            <div className="grid gap-3 sm:grid-cols-5">
              <div className="rounded-2xl border border-[var(--goaly-border)] bg-[var(--goaly-surface)] p-4 text-center">
                <p className="text-xl font-extrabold tabular-nums text-[var(--goaly-green)]">
                  {stats.goals_pace_breakdown.ahead}
                </p>
                <p className="mt-1 text-xs text-[var(--goaly-muted)]">Oldinda</p>
              </div>
              <div className="rounded-2xl border border-[var(--goaly-border)] bg-[var(--goaly-surface)] p-4 text-center">
                <p className="text-xl font-extrabold tabular-nums text-[var(--goaly-cyan)]">
                  {stats.goals_pace_breakdown.on_track}
                </p>
                <p className="mt-1 text-xs text-[var(--goaly-muted)]">Reja bo‘yicha</p>
              </div>
              <div className="rounded-2xl border border-[var(--goaly-border)] bg-[var(--goaly-surface)] p-4 text-center">
                <p className="text-xl font-extrabold tabular-nums text-[var(--goaly-orange)]">
                  {stats.goals_pace_breakdown.behind}
                </p>
                <p className="mt-1 text-xs text-[var(--goaly-muted)]">Ortda</p>
              </div>
              <div className="rounded-2xl border border-[var(--goaly-border)] bg-[var(--goaly-surface)] p-4 text-center">
                <p className="text-xl font-extrabold tabular-nums text-[var(--goaly-text)]">
                  {stats.streak.done_days}
                </p>
                <p className="mt-1 text-xs text-[var(--goaly-muted)]">To‘liq kun</p>
              </div>
              <div className="rounded-2xl border border-[var(--goaly-border)] bg-[var(--goaly-surface)] p-4 text-center">
                <p className="text-xl font-extrabold tabular-nums text-[var(--goaly-purple)]">
                  {stats.streak.partial_days}
                </p>
                <p className="mt-1 text-xs text-[var(--goaly-muted)]">Qisman kun</p>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
