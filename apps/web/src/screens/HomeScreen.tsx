import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import type { AiCoachResponse, CheckInStatus, TodayTaskItem } from '@goaly/shared';
import { isDemoMode, type ApiMode } from '../api/client.js';
import { getUserFacingErrorMessage } from '../api/errors.js';
import { api } from '../api/index.js';
import type { AppScreen } from '../app-model.js';
import {
  ArrowRightIcon,
  CalendarIcon,
  CheckCircleIcon,
  CheckIcon,
  CheckListIcon,
  FlameIcon,
  GoalCategoryIcon,
  PlusIcon,
  RefreshIcon,
  SparklesIcon,
  TargetIcon,
} from '../components/icons.js';
import { useToast } from '../components/Toast.js';
import {
  Badge,
  Button,
  clampProgress,
  DemoLabel,
  EmptyState,
  Input,
  Skeleton,
  StatusBanner,
} from '../components/ui.js';
import { hapticNotification } from '../session/telegram-runtime.js';
import { createRequestSequence, createSubmissionGuard } from './goals-model.js';
import {
  buildCategoryProgress,
  buildTaskCheckInPayload,
  buildWeeklyOverview,
  canOneTapCompleteTask,
  computeDailyProgress,
  computeHeroRings,
  formatCompactDeadline,
  formatDaysRemaining,
  formatMetricValue,
  formatUzbekDate,
  getHomeViewState,
  getLocalIsoDate,
  getRemainingTaskAmount,
  getStreakBadgeLabel,
  getTimeGreeting,
  GOAL_TYPE_ACCENTS,
  GOAL_TYPE_LABELS,
  RECURRENCE_LABELS,
  selectActiveGoals,
  type HomeDashboardData,
} from './home-model.js';
import { getTodayTaskState } from './tasks-model.js';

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

const MAX_VISIBLE_GOALS = 4;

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
      <div className="goaly-card goaly-progress-hero">
        <Skeleton className="mx-auto size-40 rounded-full sm:size-48" />
        <div className="space-y-4">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      </div>

      <div className="goaly-card goaly-streak-card">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="mt-5 h-16 w-full" />
        <div className="mt-6 grid grid-cols-7 gap-2">
          {Array.from({ length: 7 }, (_, idx) => (
            <Skeleton className="h-12 w-full rounded-full" key={idx} />
          ))}
        </div>
      </div>

      <div className="goaly-card goaly-category-card">
        <Skeleton className="h-6 w-48" />
        <div className="mt-5 space-y-4">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      </div>

      <div className="goaly-card goaly-weekly-card">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="mt-5 h-40 w-full" />
      </div>

      <section className="goaly-section">
        <Skeleton className="mb-3 h-7 w-44" />
        <div className="space-y-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Today's Task Row                                                           */
/* -------------------------------------------------------------------------- */

function TodayTaskRow({
  task,
  busy,
  expanded,
  onToggleExpand,
  onQuickSubmit,
  onCustomSubmit,
}: {
  task: TodayTaskItem;
  busy: boolean;
  expanded: boolean;
  onToggleExpand: (taskId: string | null) => void;
  onQuickSubmit: (task: TodayTaskItem, status: CheckInStatus) => Promise<void>;
  onCustomSubmit: (
    task: TodayTaskItem,
    status: CheckInStatus,
    rawValue: string,
  ) => Promise<string | null>;
}) {
  const taskState = getTodayTaskState(task);
  const remaining = getRemainingTaskAmount(task);
  const oneTapReady = canOneTapCompleteTask(task);
  const defaultDraftValue =
    task.progress_mode === 'cumulative' && remaining && remaining > 0 ? String(remaining) : '';

  const [draftValue, setDraftValue] = useState(defaultDraftValue);
  const [draftStatus, setDraftStatus] = useState<'done' | 'partial'>('done');
  const [fieldError, setFieldError] = useState('');

  useEffect(() => {
    if (expanded) {
      setDraftValue(defaultDraftValue);
      setDraftStatus('done');
      setFieldError('');
    }
  }, [expanded, defaultDraftValue]);

  const cumulativePercent =
    task.progress_mode === 'cumulative' && task.target_amount !== null && task.target_amount > 0
      ? clampProgress((task.today_total_delta / task.target_amount) * 100)
      : null;

  async function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldError('');
    const effectiveStatus: CheckInStatus =
      task.progress_mode === 'measurement' ? 'done' : draftStatus;
    const error = await onCustomSubmit(task, effectiveStatus, draftValue);
    if (error) setFieldError(error);
  }

  function handleCheckClick() {
    if (busy) return;
    if (taskState === 'completed') {
      if (task.progress_mode !== 'habit') onToggleExpand(expanded ? null : task.id);
      return;
    }
    if (oneTapReady) {
      void onQuickSubmit(task, 'done');
    } else {
      onToggleExpand(expanded ? null : task.id);
    }
  }

  const checkLabel =
    taskState === 'completed'
      ? `${task.title} bajarilgan`
      : oneTapReady
        ? `${task.title} vazifasini bajarilgan deb belgilash`
        : `${task.title} uchun qiymat kiritish`;

  return (
    <article
      className={`goaly-task ${taskState === 'completed' ? 'completed' : taskState === 'skipped' ? 'skipped' : ''}`}
    >
      <button
        aria-label={checkLabel}
        aria-pressed={taskState === 'completed'}
        className="goaly-task-check"
        disabled={busy || (taskState === 'completed' && task.progress_mode === 'habit')}
        onClick={handleCheckClick}
        title={checkLabel}
        type="button"
      >
        {taskState === 'completed' ? (
          <CheckIcon className="size-4" />
        ) : taskState === 'skipped' ? (
          <span aria-hidden="true" className="h-0.5 w-3 rounded-full bg-current" />
        ) : null}
      </button>

      <div className="goaly-task-info">
        <strong>{task.title}</strong>
        <span>
          {task.goal_title} · {RECURRENCE_LABELS[task.recurrence_type]}
          {task.is_overdue ? ' · Muddati o‘tgan' : ''}
          {task.due_date ? ` · ${formatCompactDeadline(task.due_date)}` : ''}
        </span>
      </div>

      <div className="goaly-task-progress">
        {cumulativePercent !== null && task.target_amount !== null ? (
          <>
            <div className="goaly-task-progress-label">
              <span>
                {formatMetricValue(task.today_total_delta)} / {formatMetricValue(task.target_amount)}
                {task.unit ? ` ${task.unit}` : ''}
              </span>
              <span>{cumulativePercent}%</span>
            </div>
            <div
              aria-label={`${task.title} bugungi progressi`}
              aria-valuemax={100}
              aria-valuemin={0}
              aria-valuenow={cumulativePercent}
              className="goaly-progress-track"
              role="progressbar"
            >
              <div
                className={`goaly-progress-fill ${taskState === 'completed' ? 'cyan' : 'orange'}`}
                style={cssVar('--progress', `${cumulativePercent}%`)}
              />
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge
              tone={
                taskState === 'completed'
                  ? 'success'
                  : taskState === 'skipped'
                    ? 'warning'
                    : 'neutral'
              }
            >
              {taskState === 'completed'
                ? 'Bajarildi'
                : taskState === 'skipped'
                  ? 'O‘tkazildi'
                  : 'Kutilmoqda'}
            </Badge>
            {task.today_check_ins.length > 0 &&
              task.today_check_ins.at(-1)?.recorded_value !== null && (
                <Badge tone="info">
                  {formatMetricValue(task.today_check_ins.at(-1)!.recorded_value!)}
                  {task.unit ? ` ${task.unit}` : ''}
                </Badge>
              )}
          </div>
        )}
      </div>

      <div className="goaly-task-actions">
        {taskState !== 'completed' && oneTapReady && (
          <Button
            disabled={busy}
            loading={busy}
            onClick={() => void onQuickSubmit(task, 'done')}
            size="sm"
            variant="primary"
          >
            {task.progress_mode === 'cumulative' && remaining !== null
              ? `+${formatMetricValue(remaining)}${task.unit ? ` ${task.unit}` : ''}`
              : 'Bajarildi'}
          </Button>
        )}

        {task.progress_mode !== 'habit' && (
          <Button
            aria-expanded={expanded}
            disabled={busy}
            onClick={() => onToggleExpand(expanded ? null : task.id)}
            size="sm"
            variant={taskState !== 'completed' && !oneTapReady ? 'primary' : 'secondary'}
          >
            {expanded
              ? 'Yopish'
              : taskState === 'completed'
                ? '+ Qayd'
                : task.progress_mode === 'measurement'
                  ? 'O‘lchov'
                  : 'Qiymat'}
          </Button>
        )}

        {taskState === 'pending' && (
          <Button
            disabled={busy}
            onClick={() => void onQuickSubmit(task, 'skipped')}
            size="sm"
            variant="ghost"
          >
            O‘tkazish
          </Button>
        )}
      </div>

      {expanded && task.progress_mode !== 'habit' && (
        <form
          className="goaly-task-inline-form"
          onSubmit={(event) => void handleFormSubmit(event)}
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <label
                className="mb-1 block text-xs font-medium text-[var(--goaly-text-secondary)]"
                htmlFor={`home-task-val-${task.id}`}
              >
                {task.progress_mode === 'measurement'
                  ? `O‘lchov qiymati${task.unit ? ` (${task.unit})` : ''}`
                  : `Qo‘shiladigan qiymat${task.unit ? ` (${task.unit})` : ''}`}
              </label>
              <Input
                autoFocus
                id={`home-task-val-${task.id}`}
                inputMode="decimal"
                invalid={Boolean(fieldError)}
                min={task.progress_mode === 'cumulative' ? '0.01' : undefined}
                onChange={(event) => setDraftValue(event.target.value)}
                placeholder={
                  task.progress_mode === 'measurement' ? 'Masalan: 72.5' : 'Masalan: 10'
                }
                required
                step="any"
                type="number"
                value={draftValue}
              />
            </div>

            {task.progress_mode === 'cumulative' && (
              <div
                aria-label="Qayd holati"
                className="inline-flex h-11 shrink-0 items-center rounded-xl border border-[var(--goaly-border)] bg-[var(--goaly-bg-secondary)] p-1"
                role="group"
              >
                {(['done', 'partial'] as const).map((option) => (
                  <button
                    aria-pressed={draftStatus === option}
                    className={`h-full rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                      draftStatus === option
                        ? 'bg-[var(--goaly-accent-soft)] text-[var(--goaly-accent-text)]'
                        : 'text-[var(--goaly-muted)] hover:text-[var(--goaly-text)]'
                    }`}
                    key={option}
                    onClick={() => setDraftStatus(option)}
                    type="button"
                  >
                    {option === 'done' ? 'To‘liq' : 'Qisman'}
                  </button>
                ))}
              </div>
            )}
          </div>

          {fieldError && (
            <p className="mt-2 text-xs font-medium text-[var(--goaly-danger-text)]" role="alert">
              {fieldError}
            </p>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            <Button disabled={busy} loading={busy} size="sm" type="submit" variant="primary">
              {busy ? 'Saqlanmoqda…' : 'Saqlash'}
            </Button>
            <Button
              disabled={busy}
              onClick={() => onToggleExpand(null)}
              size="sm"
              variant="ghost"
            >
              Bekor qilish
            </Button>
          </div>
        </form>
      )}
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* HomeScreen                                                                 */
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
  const [notice, setNotice] = useState('');
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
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
  const greeting = getTimeGreeting(effectiveTimezone);
  const displayName = firstName.trim() || 'foydalanuvchi';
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

  async function submitCheckIn(
    task: TodayTaskItem,
    status: CheckInStatus,
    rawValue?: string,
  ): Promise<string | null> {
    const built = buildTaskCheckInPayload({
      task,
      status,
      occurredOn: todayIsoDate,
      rawValue,
    });
    if (!built.ok) return built.message;

    let failureMessage: string | null = null;
    await runMutation(async () => {
      setBusyTaskId(task.id);
      setError('');
      setNotice('');
      try {
        await api.createCheckIn(task.goal_id, built.data);
        if (!mounted.current) return;
        setExpandedTaskId(null);
        const msg =
          status === 'skipped'
            ? `“${task.title}” bugun uchun o‘tkazib yuborildi.`
            : `“${task.title}” uchun progress saqlandi.`;
        setNotice(msg);
        hapticNotification('success');
        showToast(msg, status === 'skipped' ? 'info' : 'success');
        await loadDashboard({ silent: true });
      } catch (reason) {
        const message = getErrorMessage(reason);
        failureMessage = message;
        hapticNotification('error');
        showToast(message, 'error');
        if (mounted.current) setError(message);
      } finally {
        if (mounted.current) setBusyTaskId(null);
      }
    });
    return failureMessage;
  }

  const viewState = getHomeViewState(loading, error, data);
  const daily = data ? computeDailyProgress(data.todayTasks, data.stats) : null;
  const activeGoals = data ? selectActiveGoals(data.goals) : [];
  const visibleGoals = activeGoals.slice(0, MAX_VISIBLE_GOALS);
  const weekly = data ? buildWeeklyOverview(data.stats.daily_series, todayIsoDate) : null;
  const categories = data ? buildCategoryProgress(data.goals) : [];
  const rings = daily && weekly ? computeHeroRings(activeGoals, daily, weekly) : null;
  const streakBadge = data ? getStreakBadgeLabel(data.stats.streak.current_days) : null;

  const greetingSubtitle = !data || !daily
    ? 'Bugungi qadamlaringizni rejalashtiring va maqsadlaringiz sari izchil harakat qiling.'
    : daily.total > 0 && daily.allDone
      ? 'Bugungi barcha vazifalar bajarildi — izchil sur’atingizni davom ettiring!'
      : daily.total > 0
        ? `Bugun ${daily.remaining} ta vazifa qoldi. Kichik qadamlar katta natijalarga olib boradi.`
        : data.goals.length > 0
          ? 'Bugun rejalashtirilgan vazifa yo‘q. Faol maqsadlaringiz holatini kuzating.'
          : 'Birinchi maqsadingizni yaratib, shaxsiy rivojlanish rejangizni boshlang.';

  return (
    <div>
      {/* 2. Greeting Banner */}
      <section aria-label="Salomlashish" className="goaly-greeting">
        <div className="goaly-greeting-content">
          <div className="goaly-greeting-meta">
            <span className="goaly-greeting-date">
              <CalendarIcon />
              <span>{formattedDate}</span>
            </span>
            {isDemoMode(mode) && <DemoLabel>Demo rejimi</DemoLabel>}
          </div>
          <h1>
            {greeting}, {displayName}!
          </h1>
          <p>{greetingSubtitle}</p>
        </div>

        <div className="goaly-greeting-actions">
          <button
            className="goaly-greeting-cta"
            onClick={() => (onOpenAiGoal ? onOpenAiGoal() : onCreateGoal ? onCreateGoal() : onNavigate('goals'))}
            type="button"
          >
            <SparklesIcon />
            <span>AI bilan maqsad</span>
          </button>
          <button
            aria-label="Bosh sahifa ma’lumotlarini yangilash"
            className="goaly-greeting-refresh"
            disabled={loading || refreshing}
            onClick={() => void loadDashboard({ silent: Boolean(data) })}
            type="button"
          >
            <RefreshIcon spinning={refreshing} />
            <span>{refreshing ? 'Yangilanmoqda…' : 'Yangilash'}</span>
          </button>
        </div>

        <div aria-hidden="true" className="goaly-greeting-decoration" />
      </section>

      {notice && (
        <StatusBanner className="mb-4" tone="success">
          <div className="flex items-center justify-between gap-3">
            <span>{notice}</span>
            <button
              className="shrink-0 text-xs font-semibold underline underline-offset-2"
              onClick={() => setNotice('')}
              type="button"
            >
              Yopish
            </button>
          </div>
        </StatusBanner>
      )}

      {error && data && (
        <StatusBanner className="mb-4" title="Ma’lumotlarni yangilashda xatolik" tone="danger">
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

      {viewState === 'ready' && data && daily && weekly && rings && streakBadge && (
        <div className="goaly-dashboard-grid">
          {/* 3. Overall Progress Hero */}
          <section aria-label="Umumiy progress" className="goaly-card goaly-progress-hero">
            <div
              aria-label={`Umumiy progress ${rings.overallPercent}%, haftalik izchillik ${rings.weeklyPercent}%, bugungi bajarilish ${rings.todayPercent}%`}
              className="goaly-progress-rings"
              role="img"
            >
              <span
                className="goaly-ring goaly-ring-orange"
                style={cssVar('--progress', rings.overallPercent)}
                title={`Faol maqsadlar o‘rtacha progressi: ${rings.overallPercent}%`}
              />
              <span
                className="goaly-ring goaly-ring-purple"
                style={cssVar('--progress', rings.weeklyPercent)}
                title={`Haftalik faol kunlar: ${rings.weeklyPercent}%`}
              />
              <span
                className="goaly-ring goaly-ring-cyan"
                style={cssVar('--progress', rings.todayPercent)}
                title={`Bugungi vazifalar bajarilishi: ${rings.todayPercent}%`}
              />
              <div className="goaly-ring-center">
                <strong>{rings.overallPercent}%</strong>
                <span>Umumiy progress</span>
              </div>
            </div>

            <div className="goaly-progress-details">
              <div className="goaly-stat">
                <span aria-hidden="true" className="goaly-stat-icon orange">
                  <TargetIcon className="size-6" />
                </span>
                <div className="goaly-stat-info">
                  <strong>{data.stats.active_goals_count}</strong>
                  <span>Faol maqsadlar</span>
                </div>
              </div>

              <div className="goaly-stat">
                <span aria-hidden="true" className="goaly-stat-icon cyan">
                  <CheckCircleIcon className="size-6" />
                </span>
                <div className="goaly-stat-info">
                  <strong>
                    {daily.completed} / {daily.total}
                  </strong>
                  <span>Bugungi bajarilgan</span>
                </div>
              </div>

              <div className="goaly-stat">
                <span aria-hidden="true" className="goaly-stat-icon purple">
                  <FlameIcon className="size-6" />
                </span>
                <div className="goaly-stat-info">
                  <strong>{data.stats.streak.current_days} kun</strong>
                  <span>Joriy seriya</span>
                </div>
              </div>
            </div>
          </section>

          {/* 4. Streak Card */}
          <section aria-label="Seriya va haftalik kunlar" className="goaly-card goaly-streak-card">
            <div>
              <div className="goaly-card-heading">
                <h2>Seriya va izchillik</h2>
                <Badge tone={streakBadge.tone}>{streakBadge.label}</Badge>
              </div>

              <div className="goaly-streak-main">
                <span aria-hidden="true" className="goaly-streak-flame">
                  <FlameIcon className="size-7" />
                </span>
                <div>
                  <strong>{data.stats.streak.current_days} kunlik seriya</strong>
                  <p>
                    Eng uzun: {data.stats.streak.longest_days} kun · So‘nggi 7 kunda{' '}
                    {weekly.activeDays} faol, {Math.max(0, weekly.days.length - weekly.activeDays)}{' '}
                    qoldi
                  </p>
                </div>
              </div>

              <div aria-label="Haftalik kunlar holati" className="goaly-week-days">
                {weekly.days.map((day) => {
                  const isCompleted = day.completed > 0;
                  const isPartial = !isCompleted && day.partial > 0;
                  return (
                    <div
                      className={`goaly-week-day ${isCompleted ? 'completed' : isPartial ? 'partial' : ''} ${day.isToday ? 'today' : ''}`}
                      key={day.date}
                      title={`${day.date}: ${day.completed} bajarildi, ${day.partial} qisman, ${day.skipped} o‘tkazildi`}
                    >
                      <span className="goaly-week-day-indicator">
                        {isCompleted ? (
                          <CheckIcon className="size-4" />
                        ) : isPartial ? (
                          <span aria-hidden="true" className="size-2 rounded-full bg-current" />
                        ) : (
                          day.dayNumber || '·'
                        )}
                      </span>
                      <span>{day.weekdayShort}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="goaly-streak-footer">
              <span>To‘liq kunlar: {data.stats.streak.done_days}</span>
              <span>Qisman kunlar: {data.stats.streak.partial_days}</span>
            </div>
          </section>

          {/* 5. Category Progress */}
          <section aria-label="Yo‘nalishlar bo‘yicha progress" className="goaly-card goaly-category-card">
            <div className="goaly-card-heading">
              <h2>Yo‘nalishlar bo‘yicha</h2>
              <button className="goaly-link" onClick={() => onNavigate('goals')} type="button">
                <span>Maqsadlar</span>
                <ArrowRightIcon />
              </button>
            </div>

            {categories.length === 0 ? (
              <EmptyState
                action={
                  <Button
                    onClick={() => (onCreateGoal ? onCreateGoal() : onNavigate('goals'))}
                    size="sm"
                    variant="primary"
                  >
                    Maqsad yaratish
                  </Button>
                }
                compact
                description="Maqsad qo‘shganingizda har bir yo‘nalish bo‘yicha o‘rtacha progress shu yerda ko‘rinadi."
                icon={<TargetIcon className="size-5" />}
                title="Yo‘nalishlar hali mavjud emas"
              />
            ) : (
              <div className="goaly-category-list">
                {categories.map((category) => (
                  <div className="goaly-category-row" key={category.goalType}>
                    <span aria-hidden="true" className={`goaly-category-icon ${category.accent}`}>
                      <GoalCategoryIcon type={category.goalType} />
                    </span>
                    <span
                      className="goaly-category-name"
                      title={`${category.label} (${category.goalCount} ta maqsad)`}
                    >
                      {category.label}
                    </span>
                    <div
                      aria-label={`${category.label} yo‘nalishi progressi`}
                      aria-valuemax={100}
                      aria-valuemin={0}
                      aria-valuenow={category.percent}
                      className="goaly-progress-track"
                      role="progressbar"
                    >
                      <div
                        className={`goaly-progress-fill ${category.accent}`}
                        style={cssVar('--progress', `${category.percent}%`)}
                      />
                    </div>
                    <span className="goaly-category-value">{category.percent}%</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 6. Weekly Activity */}
          <section aria-label="Haftalik faollik" className="goaly-card goaly-weekly-card">
            <div className="goaly-card-heading">
              <h2>Haftalik faollik</h2>
              <button className="goaly-link" onClick={() => onNavigate('stats')} type="button">
                <span>Statistika</span>
                <ArrowRightIcon />
              </button>
            </div>

            <div aria-label="Grafik izohi" className="goaly-chart-legend">
              <span className="goaly-chart-legend-item">
                <i aria-hidden="true" className="goaly-legend-dot completed" />
                Bajarildi ({weekly.totalCompleted})
              </span>
              <span className="goaly-chart-legend-item">
                <i aria-hidden="true" className="goaly-legend-dot partial" />
                Qisman ({weekly.totalPartial})
              </span>
              <span className="goaly-chart-legend-item">
                <i aria-hidden="true" className="goaly-legend-dot skipped" />
                O‘tkazildi ({weekly.totalSkipped})
              </span>
            </div>

            {weekly.totalActions === 0 ? (
              <EmptyState
                compact
                description="So‘nggi 7 kunda progress qaydlari yo‘q. Bugungi birinchi qaydingiz haftalik grafikni boshlaydi."
                title="Haftalik faollik hali boshlanmagan"
              />
            ) : (
              <div
                aria-label="So‘nggi 7 kunlik faollik grafigi"
                className="goaly-chart"
                role="img"
              >
                {weekly.days.map((day) => {
                  const barPercent =
                    day.total > 0 ? Math.max(18, Math.round((day.total / weekly.maximum) * 100)) : 0;
                  return (
                    <div
                      className={`goaly-chart-column ${day.isToday ? 'today' : ''}`}
                      key={day.date}
                      title={`${day.date}: ${day.completed} bajarildi, ${day.partial} qisman, ${day.skipped} o‘tkazildi`}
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

          {/* 6.5 AI Coach Card */}
          <section aria-label="AI Murabbiy" className="goaly-card goaly-coach-card goaly-section">
            <div className="goaly-card-heading mb-3">
              <div className="flex items-center gap-2.5">
                <span aria-hidden="true" className="goaly-stat-icon purple">
                  <SparklesIcon className="size-5" />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2>AI Murabbiy</h2>
                    <Badge tone={coach?.ai_powered === false ? 'neutral' : 'accent'}>
                      {coach?.ai_powered === false ? 'Tezkor tahlil' : 'Gemini AI'}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--goaly-muted)]">
                    Real maqsadlaringiz, bugungi vazifalar va seriyangiz asosida shaxsiy tavsiya
                  </p>
                </div>
              </div>
              <Button
                loading={coachLoading}
                onClick={() => void loadCoachAdvice()}
                size="sm"
                variant={coach ? 'secondary' : 'primary'}
              >
                <SparklesIcon />
                <span>{coachLoading ? 'Tahlil…' : coach ? 'Yangilash' : 'Tahlil olish'}</span>
              </Button>
            </div>

            {coachError && <StatusBanner tone="danger">{coachError}</StatusBanner>}

            {coachLoading && !coach ? (
              <div className="space-y-2.5" role="status">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : coach ? (
              <div className="space-y-3">
                <div>
                  <h3 className="text-base font-extrabold text-[var(--goaly-text)]">
                    {coach.headline}
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--goaly-text-secondary)]">
                    {coach.summary}
                  </p>
                </div>

                <ol className="space-y-2">
                  {coach.action_items.map((item, idx) => (
                    <li
                      className="flex items-start gap-2.5 rounded-xl border border-[var(--goaly-border)] bg-[var(--goaly-surface)] px-3.5 py-2.5 text-sm text-[var(--goaly-text)]"
                      key={idx}
                    >
                      <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-[var(--goaly-accent-soft)] text-xs font-extrabold text-[var(--goaly-accent-text)]">
                        {idx + 1}
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ol>

                <p className="text-xs font-semibold text-[var(--goaly-orange)]">
                  💬 {coach.encouragement}
                </p>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--goaly-border)] bg-[var(--goaly-surface)] px-4 py-3 text-sm text-[var(--goaly-text-secondary)]">
                <span>
                  “Tahlil olish” tugmasini bosing — Gemini AI bugun qaysi qadamdan boshlash eng foydali ekanini ko‘rsatadi.
                </span>
                <button
                  className="goaly-chip-btn"
                  onClick={() => (onOpenAiGoal ? onOpenAiGoal() : onNavigate('goals'))}
                  type="button"
                >
                  <PlusIcon />
                  <span>AI suhbat bilan maqsad</span>
                </button>
              </div>
            )}
          </section>

          {/* 7. Today's Tasks */}
          <section aria-label="Bugungi vazifalar" className="goaly-section">
            <div className="goaly-section-heading">
              <h2>
                Bugungi vazifalar
                <span className="goaly-count">
                  {daily.completed}/{daily.total}
                </span>
              </h2>
              <button className="goaly-link" onClick={() => onNavigate('tasks')} type="button">
                <span>Barchasi</span>
                <ArrowRightIcon />
              </button>
            </div>

            {data.todayTasks.items.length === 0 ? (
              <div className="goaly-card">
                <EmptyState
                  action={
                    data.goals.length === 0 ? (
                      <Button
                        onClick={() => (onCreateGoal ? onCreateGoal() : onNavigate('goals'))}
                        size="sm"
                        variant="primary"
                      >
                        Maqsad yaratish
                      </Button>
                    ) : (
                      <Button onClick={() => onNavigate('tasks')} size="sm" variant="secondary">
                        Vazifalar bo‘limiga o‘tish
                      </Button>
                    )
                  }
                  description={
                    data.goals.length === 0
                      ? 'Maqsad yaratganingizdan so‘ng bugungi bajarilishi kerak bo‘lgan qadamlar shu yerda ko‘rinadi.'
                      : 'Bugun uchun rejalashtirilgan vazifa yo‘q. Istasangiz vazifalar bo‘limida mustaqil qayd qo‘shishingiz mumkin.'
                  }
                  icon={<CheckListIcon />}
                  title={
                    data.goals.length === 0
                      ? 'Bugun uchun vazifalar hali yo‘q'
                      : 'Bugun rejalashtirilgan vazifa yo‘q'
                  }
                />
              </div>
            ) : (
              <div className="goaly-task-list">
                {data.todayTasks.items.map((task) => (
                  <TodayTaskRow
                    busy={busyTaskId === task.id}
                    expanded={expandedTaskId === task.id}
                    key={task.id}
                    onCustomSubmit={(target, status, rawValue) =>
                      submitCheckIn(target, status, rawValue)
                    }
                    onQuickSubmit={async (target, status) => {
                      await submitCheckIn(target, status);
                    }}
                    onToggleExpand={setExpandedTaskId}
                    task={task}
                  />
                ))}
              </div>
            )}
          </section>

          {/* 8. Active Goals */}
          <section aria-label="Faol maqsadlar" className="goaly-section">
            <div className="goaly-section-heading">
              <h2>
                Faol maqsadlar
                <span className="goaly-count">{activeGoals.length}</span>
              </h2>
              <button className="goaly-link" onClick={() => onNavigate('goals')} type="button">
                <span>Barchasi</span>
                <ArrowRightIcon />
              </button>
            </div>

            {activeGoals.length === 0 ? (
              <div className="goaly-card">
                <EmptyState
                  action={
                    <Button
                      onClick={() =>
                        data.goals.length === 0 && onCreateGoal ? onCreateGoal() : onNavigate('goals')
                      }
                      size="sm"
                      variant="primary"
                    >
                      {data.goals.length === 0 ? '+ Yangi maqsad' : 'Maqsadlarni boshqarish'}
                    </Button>
                  }
                  description={
                    data.goals.length === 0
                      ? 'O‘qish, jamg‘arma, til o‘rganish yoki odat bo‘yicha birinchi maqsadingizni yarating.'
                      : data.stats.completed_goals_count > 0
                        ? `${data.stats.completed_goals_count} ta yakunlangan maqsadingiz bor. Yangi maqsad qo‘shing yoki mavjudlarini boshqaring.`
                        : 'Hozircha faol maqsad mavjud emas. Maqsadlar bo‘limida yangisini qo‘shing yoki holatini yangilang.'
                  }
                  icon={<TargetIcon className="size-5" />}
                  title={
                    data.goals.length === 0 ? 'Hali maqsad yaratilmagan' : 'Faol maqsadlar yo‘q'
                  }
                />
              </div>
            ) : (
              <div className="goaly-goal-list">
                {visibleGoals.map((goal) => {
                  const accent = GOAL_TYPE_ACCENTS[goal.goal_type];
                  const pct = clampProgress(goal.progress_percent);
                  return (
                    <button
                      aria-label={`${goal.title}, ${pct}%. Maqsad tafsilotlarini ochish`}
                      className="goaly-goal"
                      key={goal.id}
                      onClick={() => (onOpenGoal ? onOpenGoal(goal.id) : onNavigate('goals'))}
                      type="button"
                    >
                      <span aria-hidden="true" className={`goaly-goal-icon ${accent}`}>
                        <GoalCategoryIcon size="lg" type={goal.goal_type} />
                      </span>

                      <div className="goaly-goal-info">
                        <strong>{goal.title}</strong>
                        <span>
                          {GOAL_TYPE_LABELS[goal.goal_type]} ·{' '}
                          {formatMetricValue(goal.current_value)} /{' '}
                          {formatMetricValue(goal.target_value)} {goal.unit} ·{' '}
                          {formatCompactDeadline(goal.deadline_date)} (
                          {formatDaysRemaining(goal.days_remaining)})
                        </span>
                      </div>

                      <div
                        aria-label={`${goal.title} jarayoni`}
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

                      <span className="goaly-goal-percentage">{pct}%</span>
                    </button>
                  );
                })}

                {activeGoals.length > MAX_VISIBLE_GOALS && (
                  <Button
                    fullWidth
                    onClick={() => onNavigate('goals')}
                    size="sm"
                    variant="secondary"
                  >
                    Yana {activeGoals.length - MAX_VISIBLE_GOALS} ta faol maqsadni ko‘rish
                  </Button>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
