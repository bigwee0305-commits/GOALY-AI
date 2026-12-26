import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type {
  AiCoachResponse,
  GoalStatus,
  GoalSummary,
  GrowthSummaryResponse,
  PaceStatus,
  StatsOverviewResponse,
  StatsRange,
} from '@goaly/shared';
import { isDemoMode, type ApiMode } from '../api/client.js';
import { getUserFacingErrorMessage } from '../api/errors.js';
import { api } from '../api/index.js';
import { GOAL_HORIZON_LABELS, inferGoalHorizon, inferGoalVisualTheme } from '../catalog/plan-catalog.js';
import { VisualThemeMiniIcon } from '../components/GoalVisualWidget.js';
import { ShareStoryModal } from '../components/ShareStoryModal.js';
import {
  ChartBarIcon,
  CheckCircleIcon,
  FlameIcon,
  SparklesIcon,
  TargetIcon,
  TrophyIcon,
} from '../components/icons.js';
import { useToast } from '../components/Toast.js';
import {
  Badge,
  Button,
  clampProgress,
  DemoLabel,
  EmptyState,
  Skeleton,
  StatusBanner,
} from '../components/ui.js';
import { hapticNotification, hapticSelection } from '../session/telegram-runtime.js';
import { formatCompactDeadline, formatUzbekDate, GOAL_TYPE_ACCENTS } from './home-model.js';
import {
  buildFullAnalyticsReport,
  formatPercent,
  getDailyActivityMaximum,
  getStatisticsViewState,
  STATISTICS_PERIODS,
  type FullAnalyticsReport,
  type HeatmapCell,
  type ThemeBalanceStat,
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
      return 'Oldinda';
    case 'on_track':
      return 'Reja bo‘yicha';
    case 'behind':
      return 'Ortda';
  }
}

/* -------------------------------------------------------------------------- */
/* 1. Discipline Score Hero Gauge                                             */
/* -------------------------------------------------------------------------- */

function DisciplineHero({ report }: { report: FullAnalyticsReport }) {
  const { rank, trendDeltaPercent } = report;
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (rank.score / 100) * circumference;

  const pillars = [
    { label: 'Izchillik', value: rank.consistencyScore, tone: 'purple' },
    { label: 'Sifat', value: rank.qualityScore, tone: 'cyan' },
    { label: 'Seriya', value: rank.streakScore, tone: 'orange' },
    { label: 'Sur’at', value: rank.paceScore, tone: 'blue' },
  ] as const;

  return (
    <section aria-label="Intizom indeksi" className="goaly-stats-hero">
      <div className="goaly-stats-gauge-wrap">
        <svg aria-label={`Intizom balli ${rank.score} dan 100`} className="size-36 -rotate-90" role="img" viewBox="0 0 140 140">
          <circle
            cx="70"
            cy="70"
            fill="none"
            r={radius}
            stroke="var(--goaly-progress-track)"
            strokeWidth="12"
          />
          <circle
            className="goaly-stats-gauge-arc"
            cx="70"
            cy="70"
            fill="none"
            r={radius}
            stroke="var(--goaly-violet-main)"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
            strokeWidth="12"
          />
        </svg>
        <div className="goaly-stats-gauge-center">
          <strong>{rank.score}</strong>
          <span>/ 100 ball</span>
        </div>
      </div>

      <div className="min-w-0 flex-1 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`goaly-rank-pill ${rank.tone}`}>{rank.label}</span>
          {trendDeltaPercent !== null && (
            <span
              className={`goaly-trend-pill ${trendDeltaPercent >= 0 ? 'up' : 'down'}`}
            >
              {trendDeltaPercent >= 0 ? `↗ +${trendDeltaPercent}%` : `↘ ${trendDeltaPercent}%`}
            </span>
          )}
        </div>

        <div>
          <h2 className="text-xl font-extrabold text-[var(--goaly-text)]">
            Intizom indeksi
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-[var(--goaly-muted)]">
            Izchillik, to‘liq bajarilish, seriya kuchi va rejalar sur’atidan hisoblangan umumiy baho.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {pillars.map((p) => (
            <div className="goaly-pillar-box" key={p.label}>
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-[var(--goaly-muted)]">{p.label}</span>
                <span className="tabular-nums text-[var(--goaly-text)]">{p.value}%</span>
              </div>
              <div className="goaly-progress-track mt-1.5" style={{ height: '7px' }}>
                <div
                  className={`goaly-progress-fill ${p.tone}`}
                  style={cssVar('--progress', `${p.value}%`)}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Error & Drop-Off Diagnostics ("Xato va bo‘shliqlar analitikasi")        */
/* -------------------------------------------------------------------------- */

function ErrorDiagnosticsSection({ report }: { report: FullAnalyticsReport }) {
  const { diagnostics } = report;
  const hasAnyError =
    diagnostics.zeroActivityDays > 0 ||
    diagnostics.skippedCount > 0 ||
    diagnostics.partialCount > 0 ||
    diagnostics.atRiskGoals.length > 0;

  return (
    <section aria-label="Xato va zaif tomonlar analitikasi" className="goaly-diag-card">
      <div className="goaly-card-heading mb-4">
        <div>
          <span className="goaly-diag-eyebrow">XATO VA ZAIF TOMONLAR ANALITIKASI</span>
          <h2 className="mt-0.5">Qayerda yo‘qotish bo‘lyapti?</h2>
        </div>
        <Badge tone={hasAnyError ? 'warning' : 'success'}>
          {hasAnyError ? `${diagnostics.atRiskGoals.length} xavf · ${diagnostics.zeroActivityDays} bo‘sh kun` : 'Mukammal'}
        </Badge>
      </div>

      {/* 4 Failure Metric Tiles */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="goaly-diag-metric">
          <span className="goaly-diag-metric-label">Bo‘sh kunlar</span>
          <strong className="goaly-diag-metric-val danger">{diagnostics.zeroActivityDays} kun</strong>
          <span className="goaly-diag-metric-sub">Davrning {diagnostics.zeroActivityPercent}% qismi</span>
        </div>
        <div className="goaly-diag-metric">
          <span className="goaly-diag-metric-label">O‘tkazilgan</span>
          <strong className="goaly-diag-metric-val warn">{diagnostics.skippedCount} ta</strong>
          <span className="goaly-diag-metric-sub">Bajarilmay qolgan</span>
        </div>
        <div className="goaly-diag-metric">
          <span className="goaly-diag-metric-label">Chala qayd</span>
          <strong className="goaly-diag-metric-val info">{diagnostics.partialCount} ta</strong>
          <span className="goaly-diag-metric-sub">Yarim bajarilgan</span>
        </div>
        <div className="goaly-diag-metric">
          <span className="goaly-diag-metric-label">Eng uzun uzilish</span>
          <strong className="goaly-diag-metric-val">{diagnostics.longestZeroGapDays} kun</strong>
          <span className="goaly-diag-metric-sub">Ketma-ket bo‘sh kun</span>
        </div>
      </div>

      {/* Weakest vs Strongest Day + Potential Gain */}
      <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
        {diagnostics.weakestDay && diagnostics.strongestDay && (
          <div className="goaly-diag-compare">
            <div className="goaly-diag-compare-item weak">
              <span>Eng zaif kun</span>
              <strong>{diagnostics.weakestDay.fullLabel}</strong>
              <small>
                O‘rtacha {diagnostics.weakestDay.avgScore} qayd · {diagnostics.weakestDay.zeroDays} bo‘sh
              </small>
            </div>
            <div className="goaly-diag-compare-item strong">
              <span>Eng kuchli kun</span>
              <strong>{diagnostics.strongestDay.fullLabel}</strong>
              <small>
                O‘rtacha {diagnostics.strongestDay.avgScore} qayd · {diagnostics.strongestDay.completed} bajarildi
              </small>
            </div>
          </div>
        )}

        <div className="goaly-diag-potential">
          <span className="goaly-diag-potential-title">Yo‘qotilgan ball potensiali</span>
          {diagnostics.potentialScoreGain > 0 ? (
            <p>
              O‘tkazilgan va chala qaydlar to‘liq bajarilganda, intizom ballingiz{' '}
              <strong>+{diagnostics.potentialScoreGain} ball</strong> yuqori bo‘lib{' '}
              <strong>{Math.min(100, report.rank.score + diagnostics.potentialScoreGain)}</strong> ga
              yetardi!
            </p>
          ) : (
            <p>
              Bajarilgan qaydlar sifati yuqori — asosiy o‘sish nuqtasi bo‘sh kunlarni kamaytirish!
            </p>
          )}
        </div>
      </div>

      {/* At-Risk Goals Radar */}
      {diagnostics.atRiskGoals.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-xs font-extrabold tracking-wide text-[var(--goaly-danger-text)] uppercase">
            Diqqat talab qiluvchi rejalar ({diagnostics.atRiskGoals.length})
          </p>
          <div className="space-y-2">
            {diagnostics.atRiskGoals.map(({ goal, reason, severity }) => (
              <div className={`goaly-risk-row ${severity}`} key={goal.id}>
                <VisualThemeMiniIcon className="size-8 shrink-0" theme={inferGoalVisualTheme(goal)} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-extrabold text-[var(--goaly-text)]">
                    {goal.title}
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-[var(--goaly-muted)]">{reason}</p>
                </div>
                <Badge tone={severity === 'high' ? 'danger' : 'warning'}>
                  {Math.round(goal.progress_percent)}%
                </Badge>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Concrete Auto-Generated Corrective Actions */}
      <div className="mt-4">
        <p className="mb-2 text-xs font-extrabold tracking-wide text-[var(--goaly-muted)] uppercase">
          Tuzatish uchun aniq qadamlar
        </p>
        <ul className="space-y-2">
          {diagnostics.correctiveTips.map((tip, idx) => (
            <li className="goaly-diag-tip" key={idx}>
              <span className="goaly-diag-tip-num">{idx + 1}</span>
              <span>{tip}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Interactive Trend Chart (SVG Area Curve / Stacked Bars) + Weekdays      */
/* -------------------------------------------------------------------------- */

function ActivityTrendCard({
  stats,
  report,
}: {
  stats: StatsOverviewResponse;
  report: FullAnalyticsReport;
}) {
  const [chartType, setChartType] = useState<'area' | 'bars'>('area');
  const maximum = getDailyActivityMaximum(stats);
  const series = stats.daily_series;

  // Build SVG smooth polyline/area points
  const width = 560;
  const height = 160;
  const padX = 14;
  const padY = 16;
  const usableW = width - padX * 2;
  const usableH = height - padY * 2;

  const points = series.map((day, i) => {
    const x =
      series.length > 1
        ? padX + (i / (series.length - 1)) * usableW
        : width / 2;
    const val = day.completed_tasks + day.partial_tasks * 0.5;
    const y = padY + usableH - (val / maximum) * usableH;
    return { x, y, day, val };
  });

  const linePath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length > 0
      ? `${linePath} L${points[points.length - 1]!.x.toFixed(1)},${(height - padY).toFixed(1)} L${points[0]!.x.toFixed(1)},${(height - padY).toFixed(1)} Z`
      : '';

  const maxWeekdayScore = Math.max(1, ...report.weekdays.map((w) => w.avgScore));

  return (
    <section className="goaly-card space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-[var(--goaly-text)]">
            Faollik dinamikasi
          </h2>
          <p className="mt-0.5 text-xs text-[var(--goaly-muted)]">
            Kunlik o‘sish egri chizig‘i va bajarilish tarkibi
          </p>
        </div>
        <div className="goaly-pills-bar" role="group" aria-label="Grafik ko‘rinishi">
          <button
            aria-pressed={chartType === 'area'}
            className={`goaly-pill-tab ${chartType === 'area' ? 'active' : ''}`}
            onClick={() => {
              hapticSelection();
              setChartType('area');
            }}
            type="button"
          >
            Trend
          </button>
          <button
            aria-pressed={chartType === 'bars'}
            className={`goaly-pill-tab ${chartType === 'bars' ? 'active' : ''}`}
            onClick={() => {
              hapticSelection();
              setChartType('bars');
            }}
            type="button"
          >
            Ustunlar
          </button>
        </div>
      </div>

      {report.totalActions === 0 ? (
        <EmptyState
          compact
          description="Tanlangan davrda qaydlar topilmadi."
          title="Hali ma’lumot yo‘q"
        />
      ) : chartType === 'area' ? (
        <div>
          <svg
            aria-label="Kunlik faollik chiziqli grafigi"
            className="h-44 w-full"
            preserveAspectRatio="none"
            role="img"
            viewBox={`0 0 ${width} ${height}`}
          >
            <defs>
              <linearGradient id="goalyStatsAreaGrad" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--goaly-violet-main)" stopOpacity="0.38" />
                <stop offset="100%" stopColor="var(--goaly-violet-main)" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {[0.25, 0.5, 0.75].map((ratio) => (
              <line
                key={ratio}
                stroke="var(--goaly-border-subtle)"
                strokeDasharray="4 4"
                strokeWidth="1"
                x1={padX}
                x2={width - padX}
                y1={padY + usableH * ratio}
                y2={padY + usableH * ratio}
              />
            ))}
            {areaPath && <path d={areaPath} fill="url(#goalyStatsAreaGrad)" />}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke="var(--goaly-violet-main)"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="3"
              />
            )}
            {points.length <= 31 &&
              points.map((p) => (
                <circle
                  cx={p.x}
                  cy={p.y}
                  fill={p.val > 0 ? 'var(--goaly-violet-main)' : 'var(--goaly-border-default)'}
                  key={p.day.date}
                  r={points.length <= 10 ? 5 : 3.2}
                >
                  <title>{`${p.day.date}: ${p.day.completed_tasks} bajarildi, ${p.day.partial_tasks} qisman, ${p.day.skipped_tasks} o‘tkazildi`}</title>
                </circle>
              ))}
          </svg>
          <div className="mt-1 flex justify-between text-[11px] font-bold text-[var(--goaly-muted)]">
            <span>{series[0]?.date}</span>
            <span>Maks: {maximum} qayd/kun</span>
            <span>{series.at(-1)?.date}</span>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto pb-1">
          <div className="flex min-w-max items-end gap-1.5 px-1 pb-1" style={{ height: '150px' }}>
            {series.map((day) => {
              const count = day.completed_tasks + day.partial_tasks + day.skipped_tasks;
              const h = count > 0 ? Math.max(12, Math.round((count / maximum) * 134)) : 5;
              return (
                <div
                  className="flex w-4 flex-col justify-end sm:w-5"
                  key={day.date}
                  style={{ height: '140px' }}
                  title={`${day.date}: ${day.completed_tasks} bajarildi, ${day.partial_tasks} qisman, ${day.skipped_tasks} o‘tkazildi`}
                >
                  {count === 0 ? (
                    <span className="h-1.5 w-full rounded-full bg-[var(--goaly-progress-track)]" />
                  ) : (
                    <div
                      className="flex w-full flex-col justify-end overflow-hidden rounded-lg"
                      style={{ height: `${h}px` }}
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
        </div>
      )}

      {/* Summary Counts */}
      <div className="grid grid-cols-3 gap-2 rounded-2xl bg-[var(--goaly-bg-secondary)] p-3 text-center">
        <div>
          <p className="text-lg font-extrabold tabular-nums text-[var(--goaly-green)]">
            {report.totalCompleted}
          </p>
          <p className="text-[11px] font-bold text-[var(--goaly-muted)]">Bajarildi</p>
        </div>
        <div>
          <p className="text-lg font-extrabold tabular-nums text-[var(--goaly-violet-main)]">
            {report.totalPartial}
          </p>
          <p className="text-[11px] font-bold text-[var(--goaly-muted)]">Qisman</p>
        </div>
        <div>
          <p className="text-lg font-extrabold tabular-nums text-[var(--goaly-orange)]">
            {report.totalSkipped}
          </p>
          <p className="text-[11px] font-bold text-[var(--goaly-muted)]">O‘tkazildi</p>
        </div>
      </div>

      {/* Weekday Performance Profile */}
      <div>
        <p className="mb-2.5 text-xs font-extrabold tracking-wide text-[var(--goaly-muted)] uppercase">
          Hafta kunlari bo‘yicha kuchlilik (Du → Ya)
        </p>
        <div className="grid grid-cols-7 gap-2">
          {report.weekdays.map((w) => {
            const pct = clampProgress((w.avgScore / maxWeekdayScore) * 100);
            const isBest =
              report.diagnostics.strongestDay?.isoWeekday === w.isoWeekday && w.avgScore > 0;
            const isWorst =
              report.diagnostics.weakestDay?.isoWeekday === w.isoWeekday &&
              report.diagnostics.strongestDay?.isoWeekday !== w.isoWeekday;
            return (
              <div className="flex flex-col items-center gap-1.5" key={w.isoWeekday}>
                <span className="text-[11px] font-extrabold tabular-nums text-[var(--goaly-text)]">
                  {w.avgScore}
                </span>
                <div className="goaly-wd-bar-track">
                  <div
                    className={`goaly-wd-bar-fill ${isBest ? 'best' : isWorst ? 'worst' : ''}`}
                    style={{ height: `${Math.max(10, pct)}%` }}
                  />
                </div>
                <span
                  className={`text-[11px] font-extrabold ${
                    isBest
                      ? 'text-[var(--goaly-green)]'
                      : isWorst
                        ? 'text-[var(--goaly-orange)]'
                        : 'text-[var(--goaly-muted)]'
                  }`}
                >
                  {w.shortLabel}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Interactive Clickable Activity Heatmap                                  */
/* -------------------------------------------------------------------------- */

function ActivityHeatmapCard({ cells }: { cells: HeatmapCell[] }) {
  const [selectedDate, setSelectedDate] = useState<string>(() => cells.at(-1)?.date ?? '');
  const selected = cells.find((c) => c.date === selectedDate) ?? cells.at(-1) ?? null;

  return (
    <section className="goaly-card space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-extrabold text-[var(--goaly-text)]">Faollik xaritasi</h2>
          <p className="mt-0.5 text-xs text-[var(--goaly-muted)]">
            Istalgan kunni bosing — aniq tafsilot ko‘rinadi
          </p>
        </div>
        <div className="flex items-center gap-1 text-[10px] font-bold text-[var(--goaly-muted)]">
          <span>Kam</span>
          <i className="goaly-heat-legend l0" />
          <i className="goaly-heat-legend l1" />
          <i className="goaly-heat-legend l2" />
          <i className="goaly-heat-legend l3" />
          <i className="goaly-heat-legend l4" />
          <span>Ko‘p</span>
        </div>
      </div>

      <div className="goaly-heatmap-grid" role="grid" aria-label="Kunlik faollik xaritasi">
        {cells.map((cell) => {
          const isSelected = selected?.date === cell.date;
          return (
            <button
              aria-label={`${cell.date}: ${cell.completed} bajarildi, ${cell.partial} qisman, ${cell.skipped} o‘tkazildi`}
              aria-pressed={isSelected}
              className={`goaly-heat-cell l${cell.level} ${cell.onlySkipped ? 'only-skipped' : ''} ${isSelected ? 'selected' : ''}`}
              key={cell.date}
              onClick={() => {
                hapticSelection();
                setSelectedDate(cell.date);
              }}
              title={`${cell.date} (${cell.weekdayShort}): ${cell.completed} bajarildi`}
              type="button"
            >
              {cells.length <= 35 && <span>{cell.dayOfMonth}</span>}
            </button>
          );
        })}
      </div>

      {selected && (
        <div className="goaly-heat-inspector" role="status">
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-[var(--goaly-text)]">
              {formatUzbekDate(selected.date)} · {selected.weekdayFull}
            </p>
            <p className="mt-0.5 text-xs font-semibold text-[var(--goaly-muted)]">
              Bajarildi: <strong>{selected.completed}</strong> · Qisman:{' '}
              <strong>{selected.partial}</strong> · O‘tkazildi: <strong>{selected.skipped}</strong>
            </p>
          </div>
          <Badge
            tone={
              selected.gradeLabel === 'A’lo kun'
                ? 'success'
                : selected.gradeLabel === 'Faol kun'
                  ? 'accent'
                  : 'warning'
            }
          >
            {selected.gradeLabel}
          </Badge>
        </div>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Life Balance Radar SVG + 5 Horizons Breakdown                           */
/* -------------------------------------------------------------------------- */

function LifeBalanceRadar({ items }: { items: ThemeBalanceStat[] }) {
  const topItems = items.slice(0, 6);
  if (topItems.length < 3) {
    return (
      <div className="space-y-3">
        {topItems.map((item) => (
          <div className="space-y-1.5" key={item.theme}>
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="flex items-center gap-2 text-[var(--goaly-text)]">
                <VisualThemeMiniIcon className="size-6" theme={item.theme} />
                {item.label} ({item.count})
              </span>
              <span className="tabular-nums text-[var(--goaly-violet-main)]">
                {item.avgProgress}%
              </span>
            </div>
            <div className="goaly-progress-track" style={{ height: '9px' }}>
              <div
                className="goaly-progress-fill purple"
                style={cssVar('--progress', `${item.avgProgress}%`)}
              />
            </div>
          </div>
        ))}
      </div>
    );
  }

  const cx = 120;
  const cy = 110;
  const maxR = 76;
  const count = topItems.length;

  const polygonPoints = topItems
    .map((item, idx) => {
      const angle = (Math.PI * 2 * idx) / count - Math.PI / 2;
      const r = Math.max(12, (item.avgProgress / 100) * maxR);
      return `${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg aria-label="Hayot balansi radari" className="mx-auto h-56 w-full max-w-[260px]" role="img" viewBox="0 0 240 220">
      {[0.33, 0.66, 1].map((scale) => {
        const ringPts = topItems
          .map((_, idx) => {
            const angle = (Math.PI * 2 * idx) / count - Math.PI / 2;
            const r = maxR * scale;
            return `${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`;
          })
          .join(' ');
        return (
          <polygon
            fill="none"
            key={scale}
            points={ringPts}
            stroke="var(--goaly-border-default)"
            strokeWidth="1"
          />
        );
      })}
      {topItems.map((_, idx) => {
        const angle = (Math.PI * 2 * idx) / count - Math.PI / 2;
        return (
          <line
            key={idx}
            stroke="var(--goaly-border-subtle)"
            strokeWidth="1"
            x1={cx}
            x2={cx + maxR * Math.cos(angle)}
            y1={cy}
            y2={cy + maxR * Math.sin(angle)}
          />
        );
      })}
      <polygon
        fill="var(--goaly-violet-main)"
        fillOpacity="0.26"
        points={polygonPoints}
        stroke="var(--goaly-violet-main)"
        strokeLinejoin="round"
        strokeWidth="2.5"
      />
      {topItems.map((item, idx) => {
        const angle = (Math.PI * 2 * idx) / count - Math.PI / 2;
        const r = Math.max(12, (item.avgProgress / 100) * maxR);
        const lx = cx + (maxR + 22) * Math.cos(angle);
        const ly = cy + (maxR + 18) * Math.sin(angle);
        return (
          <g key={item.theme}>
            <circle
              cx={cx + r * Math.cos(angle)}
              cy={cy + r * Math.sin(angle)}
              fill="var(--goaly-violet-main)"
              r="4"
            />
            <text
              dominantBaseline="middle"
              fill="var(--goaly-text)"
              fontSize="10.5"
              fontWeight="800"
              textAnchor="middle"
              x={lx}
              y={ly}
            >
              {item.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* 6. Pace Donut + Goal Leaderboard                                           */
/* -------------------------------------------------------------------------- */

function GoalLeaderboardCard({
  stats,
  goals,
}: {
  stats: StatsOverviewResponse;
  goals: GoalSummary[];
}) {
  const [tab, setTab] = useState<'all' | 'top' | 'lagging'>('all');
  const { ahead, on_track, behind } = stats.goals_pace_breakdown;
  const totalPace = Math.max(1, ahead + on_track + behind);
  const aheadPct = Math.round((ahead / totalPace) * 100);
  const onTrackPct = Math.round((on_track / totalPace) * 100);
  const behindPct = Math.max(0, 100 - aheadPct - onTrackPct);

  const visibleGoals = useMemo(() => {
    const sorted = [...goals].sort((a, b) => b.progress_percent - a.progress_percent);
    if (tab === 'top') return sorted.filter((g) => g.progress_percent >= 50 || g.pace_status === 'ahead');
    if (tab === 'lagging') return sorted.filter((g) => g.pace_status === 'behind' || g.progress_percent < 40);
    return sorted;
  }, [goals, tab]);

  return (
    <section className="goaly-card space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-extrabold text-[var(--goaly-text)]">
            Rejalar reytingi va sur’ati
          </h2>
          <p className="mt-0.5 text-xs text-[var(--goaly-muted)]">
            Oldinda: {ahead} · Reja bo‘yicha: {on_track} · Ortda: {behind}
          </p>
        </div>
        <div className="goaly-pills-bar" role="group" aria-label="Reyting filtri">
          {(
            [
              ['all', 'Barchasi'],
              ['top', 'Yetakchilar'],
              ['lagging', 'Diqqat kerak'],
            ] as const
          ).map(([k, label]) => (
            <button
              aria-pressed={tab === k}
              className={`goaly-pill-tab ${tab === k ? 'active' : ''}`}
              key={k}
              onClick={() => {
                hapticSelection();
                setTab(k);
              }}
              type="button"
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Horizontal Pace Proportion Bar */}
      {ahead + on_track + behind > 0 && (
        <div className="space-y-1.5">
          <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-[var(--goaly-progress-track)]">
            {ahead > 0 && <div style={{ width: `${aheadPct}%`, background: 'var(--goaly-green)' }} />}
            {on_track > 0 && (
              <div style={{ width: `${onTrackPct}%`, background: 'var(--goaly-violet-main)' }} />
            )}
            {behind > 0 && <div style={{ width: `${behindPct}%`, background: 'var(--goaly-coral)' }} />}
          </div>
          <div className="flex flex-wrap justify-between gap-2 text-[11px] font-bold text-[var(--goaly-muted)]">
            <span className="text-[var(--goaly-green)]">● Oldinda {aheadPct}%</span>
            <span className="text-[var(--goaly-violet-main)]">● Reja bo‘yicha {onTrackPct}%</span>
            <span className="text-[var(--goaly-orange)]">● Ortda {behindPct}%</span>
          </div>
        </div>
      )}

      {visibleGoals.length === 0 ? (
        <p className="rounded-2xl bg-[var(--goaly-bg-secondary)] p-4 text-center text-xs font-semibold text-[var(--goaly-muted)]">
          Bu filtrda rejalar topilmadi.
        </p>
      ) : (
        <ul className="space-y-3">
          {visibleGoals.map((goal) => {
            const accent = GOAL_TYPE_ACCENTS[goal.goal_type];
            const pct = clampProgress(goal.progress_percent);
            const horizon = inferGoalHorizon(goal);
            const theme = inferGoalVisualTheme(goal);
            return (
              <li className="goaly-leader-row" key={goal.id}>
                <VisualThemeMiniIcon className="size-9 shrink-0" theme={theme} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="truncate text-sm font-extrabold text-[var(--goaly-text)]">
                      {goal.title}
                    </h3>
                    <span className="shrink-0 text-sm font-extrabold tabular-nums text-[var(--goaly-text)]">
                      {formatPercent(goal.progress_percent)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] font-semibold text-[var(--goaly-muted)]">
                    {GOAL_HORIZON_LABELS[horizon]} · {goalStatusLabel(goal.status)} ·{' '}
                    {paceLabel(goal.pace_status)} · {formatCompactDeadline(goal.deadline_date)}
                  </p>
                  <div className="goaly-progress-track mt-2" style={{ height: '8px' }}>
                    <div
                      className={`goaly-progress-fill ${goal.pace_status === 'behind' ? 'orange' : accent}`}
                      style={cssVar('--progress', `${pct}%`)}
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Main StatisticsScreen                                                      */
/* -------------------------------------------------------------------------- */

export function StatisticsScreen({
  mode,
  displayName = 'GOALY Foydalanuvchi',
}: {
  mode: ApiMode;
  displayName?: string;
}) {
  const { showToast } = useToast();
  const [range, setRange] = useState<StatsRange>('30d');
  const [stats, setStats] = useState<StatsOverviewResponse | null>(null);
  const [goals, setGoals] = useState<GoalSummary[]>([]);
  const [growth, setGrowth] = useState<GrowthSummaryResponse | null>(null);
  const [storyOpen, setStoryOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);
  const [weeklyAi, setWeeklyAi] = useState<AiCoachResponse | null>(null);
  const [weeklyAiLoading, setWeeklyAiLoading] = useState(false);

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
    void Promise.all([
      api.getStats({ range }),
      api.listGoals({ limit: 50 }),
      api.getGrowthSummary().catch(() => null),
    ])
      .then(([statsResult, goalsResult, growthResult]) => {
        if (!mounted.current || request !== requestSequence.current) return;
        setStats(statsResult);
        setGoals(goalsResult.items);
        if (growthResult) setGrowth(growthResult);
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

  async function loadWeeklyAiAudit() {
    if (weeklyAiLoading) return;
    setWeeklyAiLoading(true);
    try {
      const res = await api.getAiCoach({ focus: 'weekly' });
      if (mounted.current) {
        setWeeklyAi(res);
        hapticNotification('success');
      }
    } catch (reason) {
      const msg = errorMessage(reason);
      hapticNotification('error');
      showToast(msg, 'error');
    } finally {
      if (mounted.current) setWeeklyAiLoading(false);
    }
  }

  const viewState = getStatisticsViewState(loading, error, stats, goals);
  const report = useMemo(
    () => (stats ? buildFullAnalyticsReport(stats, goals) : null),
    [stats, goals],
  );

  return (
    <div className="space-y-5">
      {/* Header & Period Selector */}
      <section className="goaly-page-banner">
        <div>
          <p className="goaly-page-banner-eyebrow">Chuqur tahlil va xato auditi</p>
          <h1>Statistika</h1>
          <p>Intizom indeksi, xato analitikasi, faollik xaritasi va hayot balansi bir joyda.</p>
          {isDemoMode(mode) && (
            <div className="mt-2.5">
              <DemoLabel>Demo rejimi — jonli analitika</DemoLabel>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {viewState === 'ready' && stats && report && (
            <Button
              onClick={() => {
                hapticSelection();
                setStoryOpen(true);
              }}
              size="sm"
              variant="primary"
            >
              📤 Stories kartasi
            </Button>
          )}
          <div aria-label="Statistika davri" className="goaly-pills-bar" role="group">
            {STATISTICS_PERIODS.map((period) => (
              <button
                aria-pressed={range === period.value}
                className={`goaly-pill-tab ${range === period.value ? 'active' : ''}`}
                key={period.value}
                onClick={() => {
                  hapticSelection();
                  setRange(period.value);
                }}
                type="button"
              >
                {period.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {storyOpen && stats && report && (
        <ShareStoryModal
          botUsername={growth?.bot_username}
          disciplineScore={report.rank.score}
          displayName={displayName}
          goals={goals}
          inviteUrl={growth?.invite_url}
          onClose={() => setStoryOpen(false)}
          scoreLabel={report.rank.label}
          stats={stats}
        />
      )}

      {viewState === 'loading' && (
        <div aria-label="Statistika yuklanmoqda" className="space-y-4" role="status">
          <Skeleton className="h-44 w-full rounded-3xl" />
          <div className="goaly-kpi-grid">
            <Skeleton className="h-24 rounded-3xl" />
            <Skeleton className="h-24 rounded-3xl" />
            <Skeleton className="h-24 rounded-3xl" />
            <Skeleton className="h-24 rounded-3xl" />
          </div>
          <Skeleton className="h-64 w-full rounded-3xl" />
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
            description="Rejalaringizni qo‘shib belgilashni boshlang — bu yerda to‘liq analitika, xato tahlili va yutuqlar paydo bo‘ladi."
            icon={<ChartBarIcon />}
            title="Statistika uchun ma’lumot hali yo‘q"
          />
        </div>
      )}

      {viewState === 'ready' && stats && report && (
        <>
          {/* 1. Discipline Index Hero */}
          <DisciplineHero report={report} />

          {/* 2. 4 Playful KPI Tiles */}
          <div className="goaly-kpi-grid">
            <div className="goaly-kpi-card goaly-kpi-apricot">
              <span aria-hidden="true" className="goaly-stat-icon orange">
                <FlameIcon className="size-5" />
              </span>
              <div>
                <p className="goaly-kpi-label">Joriy seriya</p>
                <p className="goaly-kpi-value">{stats.streak.current_days} kun</p>
                <p className="goaly-kpi-note">
                  Rekord: {stats.streak.longest_days} kun
                </p>
              </div>
            </div>

            <div className="goaly-kpi-card goaly-kpi-mint">
              <span aria-hidden="true" className="goaly-stat-icon cyan">
                <CheckCircleIcon className="size-5" />
              </span>
              <div>
                <p className="goaly-kpi-label">Bajarilish sifati</p>
                <p className="goaly-kpi-value">{report.qualityRate}%</p>
                <p className="goaly-kpi-note">{report.totalActions} ta jami qayd</p>
              </div>
            </div>

            <div className="goaly-kpi-card goaly-kpi-lilac">
              <span aria-hidden="true" className="goaly-stat-icon purple">
                <TargetIcon className="size-5" />
              </span>
              <div>
                <p className="goaly-kpi-label">Faol kunlar</p>
                <p className="goaly-kpi-value">
                  {report.activeDays}/{report.totalDays}
                </p>
                <p className="goaly-kpi-note">Kuniga ~{report.avgActionsPerDay} qayd</p>
              </div>
            </div>

            <div className="goaly-kpi-card">
              <span aria-hidden="true" className="goaly-stat-icon purple">
                <TrophyIcon className="size-5" />
              </span>
              <div>
                <p className="goaly-kpi-label">O‘rtacha progress</p>
                <p className="goaly-kpi-value">{report.avgGoalProgress}%</p>
                <p className="goaly-kpi-note">
                  {stats.active_goals_count} faol · {stats.completed_goals_count} tugagan
                </p>
              </div>
            </div>
          </div>

          {/* 3. Error & Weak-Spot Diagnostics */}
          <ErrorDiagnosticsSection report={report} />

          {/* 4. Activity Trend + Clickable Heatmap */}
          <div className="grid gap-5 lg:grid-cols-2">
            <ActivityTrendCard report={report} stats={stats} />
            <ActivityHeatmapCard cells={report.heatmap} />
          </div>

          {/* 5. 5 Horizons Analytics + Life Balance Radar */}
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="goaly-card space-y-4">
              <div>
                <h2 className="text-lg font-extrabold text-[var(--goaly-text)]">
                  5 daraja bo‘yicha natija
                </h2>
                <p className="mt-0.5 text-xs text-[var(--goaly-muted)]">
                  Kunlikdan oliy maqsadgacha qaysi bosqich kuchli yoki ortda
                </p>
              </div>
              <div className="space-y-3">
                {report.horizons.map((h) => (
                  <div className="space-y-1.5" key={h.horizon}>
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-[var(--goaly-text)]">
                        {h.label}{' '}
                        <span className="text-[var(--goaly-muted)]">({h.count} ta)</span>
                      </span>
                      <span className="flex items-center gap-2 tabular-nums">
                        {h.behindCount > 0 && (
                          <span className="text-[11px] text-[var(--goaly-orange)]">
                            {h.behindCount} ortda
                          </span>
                        )}
                        <strong className="text-[var(--goaly-text)]">{h.avgProgress}%</strong>
                      </span>
                    </div>
                    <div className="goaly-progress-track" style={{ height: '9px' }}>
                      <div
                        className={`goaly-progress-fill ${h.behindCount > 0 ? 'orange' : 'purple'}`}
                        style={cssVar('--progress', `${h.avgProgress}%`)}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="goaly-card space-y-3">
              <div>
                <h2 className="text-lg font-extrabold text-[var(--goaly-text)]">Hayot balansi</h2>
                <p className="mt-0.5 text-xs text-[var(--goaly-muted)]">
                  Yo‘nalishlar o‘rtasidagi muvozanat xaritasi
                </p>
              </div>
              {report.themeBalance.length === 0 ? (
                <p className="text-xs text-[var(--goaly-muted)]">Rejalar qo‘shilgach ko‘rinadi.</p>
              ) : (
                <LifeBalanceRadar items={report.themeBalance} />
              )}
            </section>
          </div>

          {/* 6. Pace Breakdown & Goal Leaderboard */}
          <GoalLeaderboardCard goals={goals} stats={stats} />

          {/* 7. Unlockable Achievements */}
          <section className="goaly-card space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-extrabold text-[var(--goaly-text)]">
                  Yutuqlar va medallar
                </h2>
                <p className="mt-0.5 text-xs text-[var(--goaly-muted)]">
                  {report.achievements.filter((a) => a.unlocked).length} /{' '}
                  {report.achievements.length} ta medal ochildi
                </p>
              </div>
              <Badge tone="accent">Gamifikatsiya</Badge>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {report.achievements.map((badge) => (
                <div
                  className={`goaly-achieve-card ${badge.unlocked ? 'unlocked' : 'locked'}`}
                  key={badge.id}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="goaly-achieve-dot">{badge.unlocked ? '★' : '○'}</span>
                    <span className="text-[11px] font-extrabold tabular-nums opacity-80">
                      {badge.progressLabel}
                    </span>
                  </div>
                  <p className="mt-2 text-sm font-extrabold leading-tight">{badge.title}</p>
                  <p className="mt-0.5 text-[11px] opacity-75">{badge.description}</p>
                </div>
              ))}
            </div>
          </section>

          {/* 8. Gemini AI Weekly Deep Audit */}
          <section aria-label="AI haftalik chuqur audit" className="goaly-coach-lilac-tile">
            <div className="goaly-coach-row">
              <img
                alt=""
                aria-hidden="true"
                className="goaly-coach-mascot"
                src="/illustrations/coach-mascot.png"
              />
              <div className="goaly-coach-bubble">
                <span className="goaly-coach-eyebrow">
                  AI Haftalik Audit · {weeklyAi?.ai_powered === false ? 'Tezkor tahlil' : 'Gemini'}
                </span>
                <h3>{weeklyAi ? weeklyAi.headline : 'AI bilan xatolaringizni tahlil qiling'}</h3>
                <p>
                  {weeklyAi
                    ? weeklyAi.summary
                    : 'Bitta tugma bilan Gemini barcha raqamlaringizdan kelgusi hafta uchun shaxsiy strategiya tuzib beradi.'}
                </p>
              </div>
            </div>

            {weeklyAi && weeklyAi.action_items.length > 0 && (
              <ol className="goaly-coach-tips">
                {weeklyAi.action_items.map((item, idx) => (
                  <li className="goaly-coach-tip-pill" key={idx}>
                    <span>{item}</span>
                  </li>
                ))}
              </ol>
            )}

            <div className="goaly-coach-actions">
              <button
                className="goaly-task-pill-btn"
                disabled={weeklyAiLoading}
                onClick={() => void loadWeeklyAiAudit()}
                type="button"
              >
                <span className="inline-flex items-center gap-1.5">
                  <SparklesIcon className="size-4" />
                  {weeklyAiLoading
                    ? 'Tahlil qilinmoqda...'
                    : weeklyAi
                      ? 'Auditni yangilash'
                      : 'AI chuqur audit olish'}
                </span>
              </button>
              <Badge tone="neutral">{stats.timezone}</Badge>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
