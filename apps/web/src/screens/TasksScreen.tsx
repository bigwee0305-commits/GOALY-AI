import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import {
  createModeScopedCheckInSchema,
  type CheckIn,
  type CheckInStatus,
  type CreateCheckInInput,
  type GoalSummary,
  type MetricMode,
  type TodayTaskItem,
  type TodayTasksResponse,
} from '@goaly/shared';
import { isDemoMode, type ApiMode } from '../api/client.js';
import { getUserFacingErrorMessage } from '../api/errors.js';
import { api } from '../api/index.js';
import {
  CheckCircleIcon,
  CheckIcon,
  CheckListIcon,
  FlameIcon,
  PlusIcon,
  TargetIcon,
  TrophyIcon,
} from '../components/icons.js';
import { useTelegramBackButton, useToast } from '../components/Toast.js';
import {
  Badge,
  Button,
  clampProgress,
  DemoLabel,
  EmptyState,
  Field,
  Input,
  Select,
  Skeleton,
  StatusBanner,
  Textarea,
} from '../components/ui.js';
import { hapticImpact, hapticNotification, hapticSelection } from '../session/telegram-runtime.js';
import { createRequestSequence, createSubmissionGuard } from './goals-model.js';
import {
  buildTaskCheckInPayload,
  canOneTapCompleteTask,
  createIdempotencyKey,
  formatCompactDeadline,
  formatMetricValue,
  formatUzbekDate,
  getRemainingTaskAmount,
  RECURRENCE_LABELS,
} from './home-model.js';
import { getTasksViewState, getTodayTaskState } from './tasks-model.js';

type TaskFilter = 'all' | 'pending' | 'completed';

function cssVar(name: string, value: string | number): CSSProperties {
  return { [name]: value } as CSSProperties;
}

function getErrorMessage(error: unknown) {
  return getUserFacingErrorMessage(error, 'So‘rov bajarilmadi. Qayta urinib ko‘ring.');
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function statusLabel(status: CheckInStatus) {
  return status === 'done'
    ? 'Bajarildi'
    : status === 'partial'
      ? 'Qisman'
      : 'O‘tkazib yuborildi';
}

function CheckInSheet({
  goals,
  task,
  initialStatus,
  occurredOn,
  busy,
  onCancel,
  onSubmit,
}: {
  goals: GoalSummary[];
  task?: TodayTaskItem;
  initialStatus: CheckInStatus;
  occurredOn: string;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (goalId: string, input: CreateCheckInInput) => Promise<void>;
}) {
  useTelegramBackButton(true, onCancel);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) {
        event.preventDefault();
        onCancel();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [busy, onCancel]);

  const [goalId, setGoalId] = useState(task?.goal_id ?? goals[0]?.id ?? '');
  const [status, setStatus] = useState<CheckInStatus>(initialStatus);
  const remaining = task ? getRemainingTaskAmount(task) : null;
  const [value, setValue] = useState(
    remaining && remaining > 0 ? String(remaining) : task?.target_amount ? String(task.target_amount) : '',
  );
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const selectedGoal = goals.find((goal) => goal.id === goalId);
  const mode: MetricMode =
    task?.goal_id === goalId ? task.progress_mode : (selectedGoal?.metric_mode ?? 'habit');
  const unit = task?.goal_id === goalId ? (task.unit ?? selectedGoal?.unit) : selectedGoal?.unit;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (!selectedGoal) {
      setError('Avval maqsadni tanlang.');
      return;
    }
    const numericValue = value.trim() ? Number(value) : null;
    const input = {
      task_id: task?.id ?? null,
      status,
      value_delta: mode === 'cumulative' && status !== 'skipped' ? numericValue : null,
      recorded_value: mode === 'measurement' && status === 'done' ? numericValue : null,
      note: note.trim() || null,
      occurred_on: occurredOn,
      idempotency_key: createIdempotencyKey(),
    } satisfies CreateCheckInInput;
    const parsed = createModeScopedCheckInSchema(mode).safeParse(input);
    if (!parsed.success) {
      hapticNotification('error');
      setError(parsed.error.issues.map((issue) => issue.message).join(' '));
      return;
    }
    await onSubmit(goalId, parsed.data);
  }

  const allowedStatuses: CheckInStatus[] =
    mode === 'measurement' ? ['done', 'skipped'] : ['done', 'partial', 'skipped'];

  return (
    <div
      className="goaly-sheet-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
      role="presentation"
    >
      <section aria-label="Progress check-in shakli" aria-modal="true" className="goaly-sheet" role="dialog">
        <div aria-hidden="true" className="goaly-sheet-handle" />
        <div className="goaly-sheet-header">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-extrabold text-[var(--goaly-text)]">
              {task ? `Progress qaydi — ${task.title}` : 'Yangi progress qaydi'}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--goaly-muted)]">
              Kirish turi:{' '}
              {mode === 'cumulative' ? 'yig‘iluvchi qiymat' : mode === 'measurement' ? 'o‘lchov' : 'odat'}
            </p>
          </div>
          <Button disabled={busy} onClick={onCancel} size="sm" variant="ghost">
            Yopish
          </Button>
        </div>

        <div className="goaly-sheet-body">
          <form className="space-y-4" onSubmit={(event) => void submit(event)}>
            {!task && (
              <Field htmlFor="checkin-goal" label="Maqsad">
                <Select
                  id="checkin-goal"
                  onChange={(event) => setGoalId(event.target.value)}
                  value={goalId}
                >
                  {goals.map((goal) => (
                    <option key={goal.id} value={goal.id}>
                      {goal.title} · {goal.unit}
                    </option>
                  ))}
                </Select>
              </Field>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field htmlFor="checkin-status" label="Holat">
                <Select
                  id="checkin-status"
                  onChange={(event) => setStatus(event.target.value as CheckInStatus)}
                  value={status}
                >
                  {allowedStatuses.map((option) => (
                    <option key={option} value={option}>
                      {statusLabel(option)}
                    </option>
                  ))}
                </Select>
              </Field>

              {mode === 'cumulative' && status !== 'skipped' && (
                <Field htmlFor="checkin-delta" label={`Qo‘shilgan qiymat (${unit ?? 'birlik'})`}>
                  <Input
                    autoFocus
                    id="checkin-delta"
                    inputMode="decimal"
                    min="0.01"
                    onChange={(event) => setValue(event.target.value)}
                    required
                    step="any"
                    type="number"
                    value={value}
                  />
                </Field>
              )}

              {mode === 'measurement' && status === 'done' && (
                <Field htmlFor="checkin-recorded" label={`Qayd etilgan qiymat (${unit ?? 'birlik'})`}>
                  <Input
                    autoFocus
                    id="checkin-recorded"
                    inputMode="decimal"
                    onChange={(event) => setValue(event.target.value)}
                    required
                    step="any"
                    type="number"
                    value={value}
                  />
                </Field>
              )}
            </div>

            <Field htmlFor="checkin-note" label="Izoh (ixtiyoriy)">
              <Textarea
                id="checkin-note"
                maxLength={300}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Bugungi natija haqida qisqa eslatma..."
                value={note}
              />
            </Field>

            {error && <StatusBanner tone="danger">{error}</StatusBanner>}

            <div className="flex flex-wrap gap-3 pt-1">
              <Button disabled={!goals.length} loading={busy} type="submit" variant="primary">
                {busy ? 'Saqlanmoqda…' : 'Qaydni saqlash'}
              </Button>
              <Button disabled={busy} onClick={onCancel} variant="secondary">
                Bekor qilish
              </Button>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
}

export function TasksScreen({
  mode,
  onOverlayChange,
}: {
  mode: ApiMode;
  onOverlayChange?: (active: boolean) => void;
}) {
  const { showToast } = useToast();
  const [todayTasks, setTodayTasks] = useState<TodayTasksResponse | null>(null);
  const [goals, setGoals] = useState<GoalSummary[]>([]);
  const [recentCheckIns, setRecentCheckIns] = useState<CheckIn[]>([]);
  const [filter, setFilter] = useState<TaskFilter>('all');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [success, setSuccess] = useState('');
  const [formTask, setFormTask] = useState<TodayTaskItem | undefined>();
  const [formOpen, setFormOpen] = useState(false);
  const [initialStatus, setInitialStatus] = useState<CheckInStatus>('done');
  const [busy, setBusy] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  const runMutation = useRef(createSubmissionGuard()).current;
  const mounted = useRef(true);
  const initialLoadStarted = useRef(false);
  const refreshSequence = useRef(createRequestSequence()).current;

  useEffect(() => {
    onOverlayChange?.(formOpen);
    return () => onOverlayChange?.(false);
  }, [formOpen, onOverlayChange]);

  async function refresh() {
    const request = refreshSequence.next();
    setLoading(true);
    setLoadError('');
    try {
      const [taskResult, goalResult] = await Promise.all([
        api.getTodayTasks(),
        api.listGoals({ limit: 50 }),
      ]);
      if (mounted.current && refreshSequence.isCurrent(request)) {
        setTodayTasks(taskResult);
        setGoals(goalResult.items);
      }
    } catch (error) {
      if (mounted.current && refreshSequence.isCurrent(request)) {
        setLoadError(getErrorMessage(error));
      }
    } finally {
      if (mounted.current && refreshSequence.isCurrent(request)) setLoading(false);
    }
  }

  useEffect(() => {
    mounted.current = true;
    if (!initialLoadStarted.current) {
      initialLoadStarted.current = true;
      void refresh();
    }
    return () => {
      mounted.current = false;
    };
  }, []);

  function openCheckIn(task: TodayTaskItem | undefined, status: CheckInStatus) {
    hapticImpact('light');
    setFormTask(task);
    setInitialStatus(status);
    setFormOpen(true);
    setSuccess('');
  }

  async function submitCheckIn(goalId: string, input: CreateCheckInInput, taskIdForBusy?: string) {
    await runMutation(async () => {
      setBusy(true);
      if (taskIdForBusy) setBusyTaskId(taskIdForBusy);
      setLoadError('');
      setSuccess('');
      try {
        await api.createCheckIn(goalId, input);
        setFormOpen(false);
        setFormTask(undefined);
        const msg =
          input.status === 'skipped'
            ? 'Vazifa bugun uchun o‘tkazib yuborildi.'
            : 'Progress qaydi saqlandi.';
        setSuccess(msg);
        hapticNotification('success');
        showToast(msg, input.status === 'skipped' ? 'info' : 'success');
        await refresh();
        const goalDetail = await api.getGoal(goalId);
        if (mounted.current) setRecentCheckIns(goalDetail.recent_check_ins);
      } catch (error) {
        const msg = getErrorMessage(error);
        setLoadError(msg);
        hapticNotification('error');
        showToast(msg, 'error');
      } finally {
        setBusy(false);
        setBusyTaskId(null);
      }
    });
  }

  async function quickComplete(task: TodayTaskItem) {
    const built = buildTaskCheckInPayload({
      task,
      status: 'done',
      occurredOn: todayTasks?.date ?? today(),
    });
    if (!built.ok) {
      openCheckIn(task, 'done');
      return;
    }
    await submitCheckIn(task.goal_id, built.data, task.id);
  }

  const viewState = getTasksViewState(loading, loadError, todayTasks?.items.length ?? 0);
  const empty = viewState === 'empty';
  const items = todayTasks?.items ?? [];
  const total = todayTasks?.summary.total ?? 0;
  const completed = todayTasks?.summary.completed ?? 0;
  const remainingCount = todayTasks?.summary.remaining ?? 0;
  const completionPct = total > 0 ? clampProgress((completed / total) * 100) : 0;

  const filteredItems = items.filter((task) => {
    if (filter === 'all') return true;
    const state = getTodayTaskState(task);
    return filter === 'completed' ? state === 'completed' : state !== 'completed';
  });
  const pendingCount = items.filter((task) => getTodayTaskState(task) !== 'completed').length;
  const doneCount = items.filter((task) => getTodayTaskState(task) === 'completed').length;

  return (
    <div className="space-y-5">
      <section className="goaly-page-banner">
        <div>
          <p className="goaly-page-banner-eyebrow">Bugungi reja</p>
          <h1>Vazifalar</h1>
          <p>
            {todayTasks?.date ? `${formatUzbekDate(todayTasks.date)} · ` : ''}
            Bugungi qadamlaringizni bajaring va progressni qayd eting.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {isDemoMode(mode) ? (
              <DemoLabel>Demo rejimi — qaydlar jonli yangilanadi</DemoLabel>
            ) : (
              <Badge tone="neutral">Vaqt mintaqasi: {todayTasks?.timezone ?? '—'}</Badge>
            )}
          </div>
        </div>

        <Button
          disabled={!goals.length}
          onClick={() => openCheckIn(undefined, 'done')}
          variant="primary"
        >
          <PlusIcon />
          <span>Progress qaydi</span>
        </Button>
      </section>

      {success && (
        <StatusBanner tone="success">
          <div className="flex items-center justify-between gap-3">
            <span>{success}</span>
            <button className="text-xs font-semibold underline" onClick={() => setSuccess('')} type="button">
              Yopish
            </button>
          </div>
        </StatusBanner>
      )}

      {loadError && (
        <StatusBanner title="So‘rovda xatolik" tone="danger">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{loadError}</span>
            <Button onClick={() => void refresh()} size="sm" variant="secondary">
              Qayta yuklash
            </Button>
          </div>
        </StatusBanner>
      )}

      {formOpen && (
        <CheckInSheet
          busy={busy}
          goals={goals}
          initialStatus={initialStatus}
          occurredOn={todayTasks?.date ?? today()}
          onCancel={() => {
            setFormOpen(false);
            setFormTask(undefined);
          }}
          onSubmit={(goalId, input) => submitCheckIn(goalId, input, formTask?.id)}
          task={formTask}
        />
      )}

      {viewState === 'loading' ? (
        <div aria-label="Bugungi vazifalar yuklanmoqda" className="space-y-3" role="status">
          <div className="goaly-kpi-grid">
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
          </div>
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : viewState === 'error' ? null : empty ? (
        <div className="goaly-card">
          <EmptyState
            action={
              goals.length > 0 ? (
                <Button onClick={() => openCheckIn(undefined, 'done')} size="sm" variant="primary">
                  <PlusIcon />
                  <span>Mustaqil qayd qo‘shish</span>
                </Button>
              ) : undefined
            }
            description="Faol rejangizdagi bugungi vazifalar shu yerda ko‘rinadi."
            icon={<CheckListIcon />}
            title="Bugun uchun vazifa yo‘q"
          />
        </div>
      ) : (
        <>
          {total > 0 && completed === total && (
            <div className="goaly-celebration-banner" role="status">
              <span aria-hidden="true" className="goaly-celebration-icon">
                <TrophyIcon className="size-6" />
              </span>
              <div>
                <p className="text-sm font-extrabold text-[var(--goaly-text)]">
                  Ajoyib natija! Bugungi barcha vazifalar 100% bajarildi.
                </p>
                <p className="mt-0.5 text-xs text-[var(--goaly-text-secondary)]">
                  Seriyangiz mustahkamlandi — xohlasangiz qo‘shimcha progress qaydi kiritishingiz mumkin.
                </p>
              </div>
            </div>
          )}

          <div className="goaly-kpi-grid">
            <div className="goaly-kpi-card">
              <span aria-hidden="true" className="goaly-stat-icon purple">
                <TargetIcon className="size-5" />
              </span>
              <div>
                <p className="goaly-kpi-label">Jami vazifalar</p>
                <p className="goaly-kpi-value">{total}</p>
              </div>
            </div>

            <div className="goaly-kpi-card">
              <span aria-hidden="true" className="goaly-stat-icon cyan">
                <CheckCircleIcon className="size-5" />
              </span>
              <div>
                <p className="goaly-kpi-label">Bajarilgan</p>
                <p className="goaly-kpi-value">{completed}</p>
              </div>
            </div>

            <div className="goaly-kpi-card">
              <span aria-hidden="true" className="goaly-stat-icon orange">
                <FlameIcon className="size-5" />
              </span>
              <div>
                <p className="goaly-kpi-label">Qolgan / Natija</p>
                <p className="goaly-kpi-value">
                  {remainingCount} · {completionPct}%
                </p>
              </div>
            </div>
          </div>

          <div aria-label="Vazifalar filtri" className="goaly-pills-bar" role="group">
            {(
              [
                ['all', `Barchasi (${items.length})`],
                ['pending', `Kutilmoqda (${pendingCount})`],
                ['completed', `Bajarildi (${doneCount})`],
              ] as const
            ).map(([key, label]) => (
              <button
                aria-pressed={filter === key}
                className={`goaly-pill-tab ${filter === key ? 'active' : ''}`}
                key={key}
                onClick={() => {
                  hapticSelection();
                  setFilter(key);
                }}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>

          {filteredItems.length === 0 ? (
            <div className="goaly-card">
              <EmptyState
                action={
                  <Button onClick={() => setFilter('all')} size="sm" variant="secondary">
                    Barcha vazifalarni ko‘rish
                  </Button>
                }
                compact
                description="Tanlangan filtr bo‘yicha vazifa topilmadi."
                title="Bu bo‘lim bo‘sh"
              />
            </div>
          ) : (
            <div className="goaly-task-list">
              {filteredItems.map((task) => {
                const taskState = getTodayTaskState(task);
                const remaining = getRemainingTaskAmount(task);
                const oneTapReady = canOneTapCompleteTask(task);
                const isBusy = busyTaskId === task.id;
                const cumulativePct =
                  task.progress_mode === 'cumulative' && task.target_amount !== null && task.target_amount > 0
                    ? clampProgress((task.today_total_delta / task.target_amount) * 100)
                    : null;

                return (
                  <article
                    className={`goaly-task ${taskState === 'completed' ? 'completed' : taskState === 'skipped' ? 'skipped' : ''}`}
                    key={task.id}
                  >
                    <button
                      aria-label={`${task.title} vazifasini bajarish`}
                      aria-pressed={taskState === 'completed'}
                      className="goaly-task-check"
                      disabled={isBusy || (taskState === 'completed' && task.progress_mode === 'habit')}
                      onClick={() => {
                        if (oneTapReady) void quickComplete(task);
                        else openCheckIn(task, 'done');
                      }}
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
                        {task.due_date ? ` · ${formatCompactDeadline(task.due_date)}` : ''}
                      </span>
                      {task.today_check_ins.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {task.today_check_ins.map((entry) => (
                            <Badge
                              key={entry.id}
                              tone={
                                entry.status === 'done'
                                  ? 'success'
                                  : entry.status === 'partial'
                                    ? 'accent'
                                    : 'warning'
                              }
                            >
                              {statusLabel(entry.status)}
                              {entry.value_delta !== null
                                ? ` · +${formatMetricValue(entry.value_delta)} ${task.unit ?? ''}`
                                : ''}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="goaly-task-progress">
                      {cumulativePct !== null && task.target_amount !== null ? (
                        <>
                          <div className="goaly-task-progress-label">
                            <span>
                              {formatMetricValue(task.today_total_delta)} /{' '}
                              {formatMetricValue(task.target_amount)} {task.unit ?? ''}
                            </span>
                            <span>{cumulativePct}%</span>
                          </div>
                          <div
                            aria-label={`${task.title} bugungi progressi`}
                            aria-valuemax={100}
                            aria-valuemin={0}
                            aria-valuenow={cumulativePct}
                            className="goaly-progress-track"
                            role="progressbar"
                          >
                            <div
                              className={`goaly-progress-fill ${taskState === 'completed' ? 'cyan' : 'orange'}`}
                              style={cssVar('--progress', `${cumulativePct}%`)}
                            />
                          </div>
                        </>
                      ) : (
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
                              ? 'O‘tkazib yuborildi'
                              : 'Kutilmoqda'}
                        </Badge>
                      )}
                    </div>

                    <div className="goaly-task-actions">
                      {taskState !== 'completed' && oneTapReady && (
                        <Button
                          loading={isBusy}
                          onClick={() => void quickComplete(task)}
                          size="sm"
                          variant="primary"
                        >
                          {task.progress_mode === 'cumulative' && remaining !== null
                            ? `+${formatMetricValue(remaining)}${task.unit ? ` ${task.unit}` : ''}`
                            : 'Bajarildi'}
                        </Button>
                      )}
                      <Button
                        disabled={isBusy}
                        onClick={() => openCheckIn(task, 'done')}
                        size="sm"
                        variant="secondary"
                      >
                        Qayd
                      </Button>
                      {taskState === 'pending' && (
                        <Button
                          disabled={isBusy}
                          onClick={() => openCheckIn(task, 'skipped')}
                          size="sm"
                          variant="ghost"
                        >
                          O‘tkazish
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {recentCheckIns.length > 0 && (
        <section className="goaly-card">
          <h2 className="goaly-card-title">So‘nggi progress qaydlari</h2>
          <ul className="space-y-2">
            {recentCheckIns.slice(0, 6).map((item) => (
              <li
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--goaly-border)] bg-[var(--goaly-surface)] px-4 py-3 text-sm"
                key={item.id}
              >
                <span className="font-medium text-[var(--goaly-text)]">
                  {item.task_title_snapshot ?? 'Maqsad progressi'} · {statusLabel(item.status)}
                </span>
                <span className="text-xs tabular-nums text-[var(--goaly-muted)]">
                  {item.occurred_on}
                  {item.value_delta !== null
                    ? ` · +${formatMetricValue(item.value_delta)}`
                    : item.recorded_value !== null
                      ? ` · ${formatMetricValue(item.recorded_value)}`
                      : ''}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
