import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { AiCoachResponse, GoalHorizon, GoalSummary } from '@goaly/shared';
import { isDemoMode, type ApiMode } from '../api/client.js';
import { getUserFacingErrorMessage } from '../api/errors.js';
import { api } from '../api/index.js';
import type { AppScreen } from '../app-model.js';
import {
  GOAL_HORIZON_LIST,
  inferGoalHorizon,
  PLAN_CATALOG,
} from '../catalog/plan-catalog.js';
import { GoalVisualWidget } from '../components/GoalVisualWidget.js';
import {
  ArrowRightIcon,
  CheckIcon,
  PlusIcon,
  RefreshIcon,
  SparklesIcon,
  TargetIcon,
} from '../components/icons.js';
import { PlanCatalogSheet } from '../components/PlanCatalogSheet.js';
import { useToast } from '../components/Toast.js';
import { Button, DemoLabel, EmptyState, Skeleton, StatusBanner } from '../components/ui.js';
import { hapticNotification, hapticSelection } from '../session/telegram-runtime.js';
import { createRequestSequence, createSubmissionGuard } from './goals-model.js';
import {
  buildWeeklyOverview,
  computeDailyProgress,
  createIdempotencyKey,
  formatMetricValue,
  formatUzbekDate,
  getHomeViewState,
  getLocalIsoDate,
  getTimeGreeting,
  selectActiveGoals,
  type HomeDashboardData,
} from './home-model.js';

interface HomeScreenProps {
  firstName: string;
  timezone?: string;
  mode: ApiMode;
  onNavigate: (screen: AppScreen) => void;
  onCreateGoal?: () => void;
  onOpenAiGoal?: () => void;
  onOpenGoal?: (goalId: string) => void;
  onStreakLoaded?: (days: number) => void;
}

const MAX_VISIBLE_GOALS = 8;

function getErrorMessage(error: unknown): string {
  return getUserFacingErrorMessage(error, 'Ma’lumotlarni yuklab bo‘lmadi. Qayta urinib ko‘ring.');
}

function cssVar(name: string, value: string | number): CSSProperties {
  return { [name]: value } as CSSProperties;
}

/* -------------------------------------------------------------------------- */
/* Loading Skeleton                                                           */
/* -------------------------------------------------------------------------- */

function DashboardSkeleton() {
  return (
    <div aria-label="Bosh sahifa yuklanmoqda" className="goaly-dashboard-grid" role="status">
      <div className="goaly-grid-span-full space-y-3">
        <Skeleton className="h-9 w-full rounded-full" />
        <div className="goaly-visual-grid">
          <Skeleton className="h-40 w-full rounded-3xl" />
          <Skeleton className="h-40 w-full rounded-3xl" />
        </div>
      </div>

      <div className="goaly-card">
        <Skeleton className="h-24 w-full rounded-3xl" />
        <div className="mt-5 grid grid-cols-7 gap-2">
          {Array.from({ length: 7 }, (_, idx) => (
            <Skeleton className="h-10 w-full rounded-full" key={idx} />
          ))}
        </div>
      </div>

      <Skeleton className="h-44 w-full rounded-3xl" />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* HomeScreen — Horizon Plans & Interactive Visual Widgets First              */
/* -------------------------------------------------------------------------- */

export function HomeScreen({
  firstName,
  timezone,
  mode,
  onNavigate,
  onCreateGoal,
  onOpenAiGoal,
  onOpenGoal,
  onStreakLoaded,
}: HomeScreenProps) {
  const { showToast } = useToast();
  const [data, setData] = useState<HomeDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [busyGoalId, setBusyGoalId] = useState<string | null>(null);
  const [horizonFilter, setHorizonFilter] = useState<GoalHorizon | 'all'>('all');
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [coach, setCoach] = useState<AiCoachResponse | null>(null);
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachError, setCoachError] = useState('');

  const mounted = useRef(true);
  const initialLoadStarted = useRef(false);
  const requestSequence = useRef(createRequestSequence()).current;
  const runMutation = useRef(createSubmissionGuard()).current;
  const onStreakLoadedRef = useRef(onStreakLoaded);
  onStreakLoadedRef.current = onStreakLoaded;

  async function loadDashboard(options: { silent?: boolean } = {}) {
    const request = requestSequence.next();
    if (options.silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError('');
    try {
      const [todayTasks, goalsResult, stats] = await Promise.all([
        api.getTodayTasks(),
        api.listGoals({ limit: 50 }),
        api.getStats({ range: '7d' }),
      ]);
      if (mounted.current && requestSequence.isCurrent(request)) {
        setData({
          todayTasks,
          goals: goalsResult.items,
          stats,
        });
        onStreakLoadedRef.current?.(stats.streak.current_days);
      }
    } catch (reason) {
      if (mounted.current && requestSequence.isCurrent(request)) {
        setError(getErrorMessage(reason));
      }
    } finally {
      if (mounted.current && requestSequence.isCurrent(request)) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }

  useEffect(() => {
    mounted.current = true;
    if (!initialLoadStarted.current) {
      initialLoadStarted.current = true;
      void loadDashboard();
    }
    return () => {
      mounted.current = false;
    };
  }, []);

  const effectiveTimezone =
    data?.todayTasks.timezone ?? data?.stats.timezone ?? timezone ?? 'Asia/Tashkent';
  const todayIsoDate = data?.todayTasks.date ?? getLocalIsoDate(effectiveTimezone);
  const lastDateRef = useRef(todayIsoDate);
  lastDateRef.current = todayIsoDate;

  useEffect(() => {
    function checkDayRollover() {
      const currentLocalDate = getLocalIsoDate(effectiveTimezone);
      if (currentLocalDate !== lastDateRef.current) {
        lastDateRef.current = currentLocalDate;
        void loadDashboard({ silent: true });
      }
    }
    function handleVisibility() {
      if (document.visibilityState === 'visible') {
        checkDayRollover();
      }
    }
    document.addEventListener('visibilitychange', handleVisibility);
    const interval = window.setInterval(checkDayRollover, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(interval);
    };
  }, [effectiveTimezone]);
  const greeting = getTimeGreeting(effectiveTimezone);
  const displayName = firstName.trim() || 'do‘stim';
  const formattedDate = formatUzbekDate(todayIsoDate);

  async function loadCoachAdvice() {
    if (coachLoading) return;
    setCoachLoading(true);
    setCoachError('');
    try {
      const advice = await api.getAiCoach({ focus: 'daily' });
      if (mounted.current) {
        setCoach(advice);
        hapticNotification('success');
      }
    } catch (reason) {
      const msg = getErrorMessage(reason);
      if (mounted.current) {
        setCoachError(msg);
        hapticNotification('error');
        showToast(msg, 'error');
      }
    } finally {
      if (mounted.current) setCoachLoading(false);
    }
  }

  async function handleQuickGoalIncrement(goal: GoalSummary, delta: number, label?: string) {
    await runMutation(async () => {
      setBusyGoalId(goal.id);
      setError('');
      try {
        await api.createCheckIn(goal.id, {
          task_id: null,
          status: 'done',
          value_delta: goal.metric_mode === 'cumulative' ? delta : null,
          recorded_value:
            goal.metric_mode === 'measurement'
              ? Math.max(0, goal.current_value + delta)
              : null,
          note: label ?? null,
          occurred_on: todayIsoDate,
          idempotency_key: createIdempotencyKey(),
        });
        if (!mounted.current) return;
        const msg = label
          ? `${label} belgilandi!`
          : `“${goal.title}” +${formatMetricValue(delta)} ${goal.unit} qo‘shildi!`;
        hapticNotification('success');
        showToast(msg, 'success');
        await loadDashboard({ silent: true });
      } catch (reason) {
        const msg = getErrorMessage(reason);
        hapticNotification('error');
        showToast(msg, 'error');
        if (mounted.current) setError(msg);
      } finally {
        if (mounted.current) setBusyGoalId(null);
      }
    });
  }

  const viewState = getHomeViewState(loading, error, data);
  const daily = data ? computeDailyProgress(data.todayTasks, data.stats) : null;
  const activeGoals = data ? selectActiveGoals(data.goals) : [];
  const filteredActiveGoals =
    horizonFilter === 'all'
      ? activeGoals
      : activeGoals.filter((goal) => inferGoalHorizon(goal) === horizonFilter);
  const visibleGoals = filteredActiveGoals.slice(0, MAX_VISIBLE_GOALS);
  const weekly = data ? buildWeeklyOverview(data.stats.daily_series, todayIsoDate) : null;

  const defaultCoachTitle =
    daily && daily.total > 0 && daily.allDone
      ? `Barakalla, ${displayName}!`
      : `Zo‘r ketyapsan, ${displayName}!`;

  const defaultCoachSubtitle =
    activeGoals.length === 0
      ? '100 ta tayyor rejadan tanlang — birga boshlaymiz.'
      : `${activeGoals.length} ta faol rejangiz bor. Bugun kichik qadam tashlang!`;

  return (
    <div>
      {/* 1. Greeting & Tactile 3D CTAs */}
      <section aria-label="Salomlashish" className="goaly-playful-hero">
        <div className="goaly-playful-hero-top">
          <div>
            <h1>
              {greeting}, {displayName}!
            </h1>
            <p className="goaly-playful-date">
              <span>{formattedDate}</span>
              {isDemoMode(mode) && <DemoLabel>Demo</DemoLabel>}
            </p>
          </div>
          <button
            aria-label="Ma’lumotlarni yangilash"
            className="goaly-refresh-pill"
            disabled={loading || refreshing}
            onClick={() => void loadDashboard({ silent: Boolean(data) })}
            type="button"
          >
            <RefreshIcon spinning={refreshing} />
            <span>{refreshing ? '...' : 'Yangilash'}</span>
          </button>
        </div>

        <div className="goaly-hero-cta-row">
          <button
            className="goaly-playful-cta"
            onClick={() =>
              onOpenAiGoal ? onOpenAiGoal() : onCreateGoal ? onCreateGoal() : onNavigate('goals')
            }
            type="button"
          >
            <SparklesIcon className="size-5" />
            <span>AI bilan maqsad</span>
          </button>
          <button
            className="goaly-playful-cta-secondary"
            onClick={() => {
              hapticSelection();
              setCatalogOpen(true);
            }}
            type="button"
          >
            <TargetIcon className="size-5" />
            <span>{PLAN_CATALOG.length} ta tayyor reja</span>
          </button>
        </div>
      </section>

      {catalogOpen && (
        <PlanCatalogSheet
          initialHorizon={horizonFilter}
          onClose={() => setCatalogOpen(false)}
          onCreated={async () => {
            await loadDashboard({ silent: true });
          }}
          timezone={effectiveTimezone}
        />
      )}

      {error && data && (
        <StatusBanner className="mb-4" title="Yangilashda xatolik" tone="danger">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            <Button
              onClick={() => void loadDashboard({ silent: true })}
              size="sm"
              variant="secondary"
            >
              Qayta urinish
            </Button>
          </div>
        </StatusBanner>
      )}

      {viewState === 'loading' && <DashboardSkeleton />}

      {viewState === 'error' && (
        <div className="goaly-card">
          <StatusBanner title="Bosh sahifani yuklab bo‘lmadi" tone="danger">
            {error}
          </StatusBanner>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => void loadDashboard()} variant="primary">
              Qayta urinish
            </Button>
            <Button onClick={() => onNavigate('goals')} variant="secondary">
              Maqsadlarga o‘tish
            </Button>
          </div>
        </div>
      )}

      {viewState === 'ready' && data && daily && weekly && (
        <div className="goaly-dashboard-grid">
          {/* 2. TOP SECTION — Kunlik, Haftalik, Oylik, Yillik, Oliy Rejalar */}
          <section aria-label="Faol rejalar" className="goaly-section goaly-grid-span-full">
            <div className="goaly-section-heading">
              <div className="flex items-center gap-2.5">
                <h2>Rejalarim</h2>
                <span className="goaly-count">{filteredActiveGoals.length} ta</span>
              </div>
              <button className="goaly-link" onClick={() => onNavigate('goals')} type="button">
                <span>Barchasi</span>
                <ArrowRightIcon />
              </button>
            </div>

            <div aria-label="Reja darajasi bo‘yicha filtr" className="goaly-pills-bar mb-3" role="group">
              <button
                aria-pressed={horizonFilter === 'all'}
                className={`goaly-pill-tab ${horizonFilter === 'all' ? 'active' : ''}`}
                onClick={() => {
                  hapticSelection();
                  setHorizonFilter('all');
                }}
                type="button"
              >
                Barchasi
              </button>
              {GOAL_HORIZON_LIST.map((h) => (
                <button
                  aria-pressed={horizonFilter === h.id}
                  className={`goaly-pill-tab ${horizonFilter === h.id ? 'active' : ''}`}
                  key={h.id}
                  onClick={() => {
                    hapticSelection();
                    setHorizonFilter(h.id);
                  }}
                  type="button"
                >
                  {h.shortLabel}
                </button>
              ))}
            </div>

            {filteredActiveGoals.length === 0 ? (
              <div className="goaly-card">
                <EmptyState
                  action={
                    <Button onClick={() => setCatalogOpen(true)} size="sm" variant="primary">
                      + {PLAN_CATALOG.length} ta tayyor rejadan tanlash
                    </Button>
                  }
                  compact
                  description="Suv ichish, 5 vaqt namoz, kitob o‘qish, jamg‘arma yoki oliy orzularingizdan tanlang."
                  icon={<TargetIcon className="size-5" />}
                  title={
                    horizonFilter === 'all'
                      ? 'Faol rejalar hali yo‘q'
                      : 'Bu darajada hali reja yo‘q'
                  }
                />
              </div>
            ) : (
              <div className="space-y-3">
                <div className="goaly-visual-grid">
                  {visibleGoals.map((goal) => (
                    <GoalVisualWidget
                      busy={busyGoalId === goal.id}
                      goal={goal}
                      key={goal.id}
                      onOpenGoal={(id) => (onOpenGoal ? onOpenGoal(id) : onNavigate('goals'))}
                      onQuickIncrement={handleQuickGoalIncrement}
                      timezone={effectiveTimezone}
                      todayDate={todayIsoDate}
                    />
                  ))}
                </div>

                {filteredActiveGoals.length > MAX_VISIBLE_GOALS && (
                  <Button
                    fullWidth
                    onClick={() => onNavigate('goals')}
                    size="sm"
                    variant="secondary"
                  >
                    Yana {filteredActiveGoals.length - MAX_VISIBLE_GOALS} ta rejani ko‘rish
                  </Button>
                )}
              </div>
            )}
          </section>

          {/* 3. Apricot Streak Hero Tile */}
          <section aria-label="Seriya va haftalik kunlar" className="goaly-apricot-tile">
            <div className="goaly-streak-hero-top">
              <div>
                <span className="goaly-streak-big-num">{data.stats.streak.current_days}</span>
                <span className="goaly-streak-big-label">kun ketma-ket</span>
                <p className="goaly-streak-submeta">
                  Eng uzun: {data.stats.streak.longest_days} kun · Faol rejalar: {activeGoals.length}
                </p>
              </div>
              <img
                alt=""
                aria-hidden="true"
                className="goaly-streak-flame-img"
                src="/illustrations/streak-flame.png"
              />
            </div>

            <div aria-label="Haftalik kunlar holati" className="goaly-week-days">
              {weekly.days.map((day) => {
                const isCompleted = day.completed > 0;
                const isPartial = !isCompleted && day.partial > 0;
                return (
                  <div
                    className={`goaly-week-day ${isCompleted ? 'completed' : isPartial ? 'partial' : ''} ${day.isToday ? 'today' : ''}`}
                    key={day.date}
                    title={`${day.date}: ${day.completed} bajarildi, ${day.partial} qisman`}
                  >
                    <span className="goaly-week-day-indicator">
                      {isCompleted ? (
                        <CheckIcon className="size-4.5" />
                      ) : (
                        day.dayNumber || '·'
                      )}
                    </span>
                    <span>{day.weekdayShort}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 4. AI Coach Lilac Tile with 3D Clay Mountain Mascot */}
          <section aria-label="AI Murabbiy" className="goaly-coach-lilac-tile">
            <div className="goaly-coach-row">
              <img
                alt=""
                aria-hidden="true"
                className="goaly-coach-mascot"
                src="/illustrations/coach-mascot.png"
              />
              <div className="goaly-coach-bubble">
                <span className="goaly-coach-eyebrow">
                  AI Murabbiy · {coach?.ai_powered === false ? 'Tezkor tahlil' : 'Gemini'}
                </span>
                <h3>{coach ? coach.headline : defaultCoachTitle}</h3>
                <p>{coach ? coach.summary : defaultCoachSubtitle}</p>
              </div>
            </div>

            {coachError && <StatusBanner tone="danger">{coachError}</StatusBanner>}

            {coachLoading && !coach && (
              <div className="space-y-2" role="status">
                <Skeleton className="h-11 w-full rounded-2xl" />
                <Skeleton className="h-11 w-full rounded-2xl" />
              </div>
            )}

            {coach && coach.action_items.length > 0 && (
              <ol className="goaly-coach-tips">
                {coach.action_items.map((item, idx) => (
                  <li className="goaly-coach-tip-pill" key={idx}>
                    <span>{item}</span>
                  </li>
                ))}
              </ol>
            )}

            <div className="goaly-coach-actions">
              <button
                className="goaly-task-pill-btn"
                disabled={coachLoading}
                onClick={() => void loadCoachAdvice()}
                type="button"
              >
                {coachLoading ? 'Tahlil...' : coach ? 'Maslahatni yangilash' : 'Maslahat olish'}
              </button>
              <button
                className="goaly-chip-btn"
                onClick={() => (onOpenAiGoal ? onOpenAiGoal() : onNavigate('goals'))}
                type="button"
              >
                <PlusIcon className="size-4" />
                <span>Yangi reja</span>
              </button>
            </div>
          </section>

          {/* 5. Compact Weekly Activity Chart */}
          <section aria-label="Haftalik faollik" className="goaly-card goaly-grid-span-full">
            <div className="goaly-card-heading">
              <h2>Haftalik faollik</h2>
              <button className="goaly-link" onClick={() => onNavigate('stats')} type="button">
                <span>Statistika</span>
                <ArrowRightIcon />
              </button>
            </div>

            {weekly.totalActions === 0 ? (
              <EmptyState
                compact
                description="So‘nggi 7 kunda qaydlar yo‘q. Yuqoridagi rejalardan birini belgilab boshlang!"
                title="Haftalik grafik hali bo‘sh"
              />
            ) : (
              <div
                aria-label="So‘nggi 7 kunlik faollik grafigi"
                className="goaly-chart"
                role="img"
              >
                {weekly.days.map((day) => {
                  const barPercent =
                    day.total > 0 ? Math.max(22, Math.round((day.total / weekly.maximum) * 100)) : 0;
                  return (
                    <div
                      className={`goaly-chart-column ${day.isToday ? 'today' : ''}`}
                      key={day.date}
                      title={`${day.date}: ${day.completed} bajarildi, ${day.partial} qisman`}
                    >
                      <div
                        className={`goaly-chart-bar ${day.total === 0 ? 'empty' : ''}`}
                        style={day.total > 0 ? cssVar('--bar-height', `${barPercent}%`) : undefined}
                      >
                        {day.skipped > 0 && (
                          <span
                            className="goaly-chart-seg-skipped"
                            style={{ flexGrow: day.skipped }}
                          />
                        )}
                        {day.partial > 0 && (
                          <span
                            className="goaly-chart-seg-partial"
                            style={{ flexGrow: day.partial }}
                          />
                        )}
                        {day.completed > 0 && (
                          <span
                            className="goaly-chart-seg-completed"
                            style={{ flexGrow: day.completed }}
                          />
                        )}
                      </div>
                      <span className="goaly-chart-label">{day.weekdayShort}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
