import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import {
  createGoalSchema,
  updateGoalSchema,
  type CreateGoalInput,
  type GoalDetailResponse,
  type GoalPriority,
  type GoalStatus,
  type GoalSummary,
  type GoalType,
  type MetricDirection,
  type MetricMode,
  type PaceStatus,
  type UpdateGoalRequest,
} from '@goaly/shared';
import { isDemoMode, type ApiMode } from '../api/client.js';
import { getUserFacingErrorMessage } from '../api/errors.js';
import { api } from '../api/index.js';
import { GoalCategoryIcon, PlusIcon, TargetIcon } from '../components/icons.js';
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
  type BadgeTone,
} from '../components/ui.js';
import { createRequestSequence, createSubmissionGuard, isGoalListEmpty } from './goals-model.js';
import {
  formatCompactDeadline,
  formatDaysRemaining,
  formatMetricValue,
  GOAL_TYPE_ACCENTS,
  GOAL_TYPE_LABELS,
  PACE_STATUS_LABELS,
} from './home-model.js';

const PRIORITY_LABELS: Record<GoalPriority, string> = {
  low: 'Past',
  medium: 'O‘rta',
  high: 'Yuqori',
};

const STATUS_LABELS: Record<GoalStatus, string> = {
  active: 'Faol',
  paused: 'To‘xtatilgan',
  completed: 'Yakunlangan',
  archived: 'Arxivlangan',
};

const GOAL_TYPE_DEFAULTS: Record<
  GoalType,
  { unit: string; metricMode: MetricMode; direction: MetricDirection; start: number; target: number }
> = {
  reading: { unit: 'sahifa', metricMode: 'cumulative', direction: 'increase', start: 0, target: 600 },
  language: { unit: 'dars', metricMode: 'cumulative', direction: 'increase', start: 0, target: 40 },
  running: { unit: 'km', metricMode: 'cumulative', direction: 'increase', start: 0, target: 50 },
  savings: { unit: 'mln so‘m', metricMode: 'cumulative', direction: 'increase', start: 0, target: 10 },
  weight: { unit: 'kg', metricMode: 'measurement', direction: 'decrease', start: 80, target: 74 },
  business: { unit: 'kun', metricMode: 'habit', direction: 'increase', start: 0, target: 30 },
  custom: { unit: 'birlik', metricMode: 'cumulative', direction: 'increase', start: 0, target: 20 },
};

const GOAL_TYPES: GoalType[] = ['reading', 'language', 'running', 'savings', 'weight', 'business', 'custom'];

type FilterTab = 'all' | 'active' | 'paused' | 'completed';

function cssVar(name: string, value: string | number): CSSProperties {
  return { [name]: value } as CSSProperties;
}

function errorMessage(error: unknown) {
  return getUserFacingErrorMessage(error, 'So‘rov bajarilmadi. Qayta urinib ko‘ring.');
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function nextMonth() {
  const date = new Date();
  date.setMonth(date.getMonth() + 1);
  return date.toISOString().slice(0, 10);
}

function paceTone(status: PaceStatus): BadgeTone {
  if (status === 'ahead') return 'success';
  if (status === 'behind') return 'warning';
  return 'info';
}

function statusTone(status: GoalStatus): BadgeTone {
  if (status === 'completed') return 'success';
  if (status === 'paused') return 'warning';
  if (status === 'archived') return 'neutral';
  return 'accent';
}

function GoalForm({
  initial,
  onSubmit,
  onCancel,
  busy,
}: {
  initial?: GoalSummary;
  onSubmit: (values: CreateGoalInput | UpdateGoalRequest) => Promise<void>;
  onCancel: () => void;
  busy: boolean;
}) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [goalType, setGoalType] = useState<GoalType>(initial?.goal_type ?? 'reading');
  const [metricMode, setMetricMode] = useState<MetricMode>(initial?.metric_mode ?? 'cumulative');
  const [direction, setDirection] = useState<MetricDirection>(initial?.metric_direction ?? 'increase');
  const [unit, setUnit] = useState(initial?.unit ?? 'sahifa');
  const [startValue, setStartValue] = useState(String(initial?.start_value ?? 0));
  const [target, setTarget] = useState(String(initial?.target_value ?? 600));
  const [priority, setPriority] = useState<GoalPriority>(initial?.priority ?? 'medium');
  const [deadline, setDeadline] = useState(initial?.deadline_date ?? nextMonth());
  const [status, setStatus] = useState<GoalStatus>(initial?.status ?? 'active');
  const [fieldError, setFieldError] = useState('');

  function selectType(nextType: GoalType) {
    setGoalType(nextType);
    if (!initial) {
      const preset = GOAL_TYPE_DEFAULTS[nextType];
      setUnit(preset.unit);
      setMetricMode(preset.metricMode);
      setDirection(preset.direction);
      setStartValue(String(preset.start));
      setTarget(String(preset.target));
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldError('');
    if (initial) {
      const parsed = updateGoalSchema.safeParse({
        title,
        description: description || null,
        priority,
        target_value: Number(target),
        deadline_date: deadline,
        status,
      });
      if (!parsed.success) {
        setFieldError(parsed.error.issues.map((issue) => issue.message).join(' '));
        return;
      }
      await onSubmit(parsed.data);
      return;
    }

    const effectiveStart = metricMode === 'habit' ? 0 : Number(startValue);
    const effectiveDirection: MetricDirection = metricMode === 'habit' ? 'increase' : direction;
    const parsed = createGoalSchema.safeParse({
      title,
      description: description || null,
      goal_type: goalType,
      metric_mode: metricMode,
      metric_direction: effectiveDirection,
      unit: unit.trim() || 'birlik',
      start_value: effectiveStart,
      target_value: Number(target),
      start_date: today(),
      deadline_date: deadline,
      priority,
      planning_mode: 'rule-based',
      auto_plan: false,
    });
    if (!parsed.success) {
      setFieldError(parsed.error.issues.map((issue) => issue.message).join(' '));
      return;
    }
    await onSubmit(parsed.data);
  }

  return (
    <form className="mt-4 space-y-4" onSubmit={(event) => void submit(event)}>
      {!initial && (
        <div>
          <p className="mb-2 text-sm font-medium text-[var(--goaly-text-secondary)]">Yo‘nalish</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            {GOAL_TYPES.map((type) => {
              const active = goalType === type;
              const accent = GOAL_TYPE_ACCENTS[type];
              return (
                <button
                  aria-pressed={active}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all ${
                    active
                      ? 'border-[var(--goaly-purple)] bg-[var(--goaly-accent-soft)] text-[var(--goaly-text)] shadow-[var(--goaly-glow-purple)]'
                      : 'border-[var(--goaly-border)] bg-[var(--goaly-surface)] text-[var(--goaly-text-secondary)] hover:border-[var(--goaly-purple)]'
                  }`}
                  key={type}
                  onClick={() => selectType(type)}
                  type="button"
                >
                  <span aria-hidden="true" className={`goaly-category-icon ${accent} shrink-0`}>
                    <GoalCategoryIcon type={type} />
                  </span>
                  <span className="truncate">{GOAL_TYPE_LABELS[type]}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field htmlFor="goal-title" label="Maqsad nomi">
          <Input
            autoFocus
            id="goal-title"
            maxLength={120}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Masalan: 12 ta kitob o‘qish"
            required
            value={title}
          />
        </Field>

        <Field htmlFor="goal-priority" label="Muhimlik">
          <Select
            id="goal-priority"
            onChange={(event) => setPriority(event.target.value as GoalPriority)}
            value={priority}
          >
            {Object.entries(PRIORITY_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <Field htmlFor="goal-desc" label="Qisqa tavsif (ixtiyoriy)">
        <Textarea
          id="goal-desc"
          maxLength={1000}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Maqsadga erishish rejasi yoki motivatsiya..."
          value={description}
        />
      </Field>

      {!initial && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Field htmlFor="goal-mode" label="O‘lchov turi">
            <Select
              id="goal-mode"
              onChange={(event) => {
                const next = event.target.value as MetricMode;
                setMetricMode(next);
                if (next === 'habit') {
                  setStartValue('0');
                  setDirection('increase');
                }
              }}
              value={metricMode}
            >
              <option value="cumulative">Yig‘iluvchi (sahifa, km, so‘m)</option>
              <option value="habit">Kunlik odat (kunlar soni)</option>
              <option value="measurement">O‘lchov (masalan, vazn)</option>
            </Select>
          </Field>

          <Field htmlFor="goal-unit" label="O‘lchov birligi">
            <Input
              id="goal-unit"
              maxLength={32}
              onChange={(event) => setUnit(event.target.value)}
              placeholder="sahifa / km / dars"
              required
              value={unit}
            />
          </Field>

          <Field htmlFor="goal-direction" label="Yo‘nalish">
            <Select
              disabled={metricMode === 'habit'}
              id="goal-direction"
              onChange={(event) => setDirection(event.target.value as MetricDirection)}
              value={metricMode === 'habit' ? 'increase' : direction}
            >
              <option value="increase">Oshirish</option>
              <option value="decrease">Kamaytirish</option>
              {metricMode === 'measurement' && <option value="maintain">Saqlash</option>}
            </Select>
          </Field>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        {!initial && metricMode !== 'habit' && (
          <Field htmlFor="goal-start" label="Boshlang‘ich qiymat">
            <Input
              id="goal-start"
              inputMode="decimal"
              onChange={(event) => setStartValue(event.target.value)}
              required
              step="any"
              type="number"
              value={startValue}
            />
          </Field>
        )}

        <Field htmlFor="goal-target" label={`Maqsad qiymati (${unit})`}>
          <Input
            id="goal-target"
            inputMode="decimal"
            min={metricMode === 'habit' ? '1' : undefined}
            onChange={(event) => setTarget(event.target.value)}
            required
            step={metricMode === 'habit' ? '1' : 'any'}
            type="number"
            value={target}
          />
        </Field>

        <Field htmlFor="goal-deadline" label="Tugash sanasi">
          <Input
            id="goal-deadline"
            min={initial ? undefined : today()}
            onChange={(event) => setDeadline(event.target.value)}
            required
            type="date"
            value={deadline}
          />
        </Field>

        {initial && (
          <Field htmlFor="goal-status" label="Holat">
            <Select
              id="goal-status"
              onChange={(event) => setStatus(event.target.value as GoalStatus)}
              value={status}
            >
              <option value="active">Faol</option>
              <option value="paused">To‘xtatilgan</option>
              <option value="completed">Yakunlangan</option>
            </Select>
          </Field>
        )}
      </div>

      {fieldError && (
        <StatusBanner tone="danger">{fieldError}</StatusBanner>
      )}

      <div className="flex flex-wrap gap-3 pt-1">
        <Button loading={busy} type="submit" variant="primary">
          {busy ? 'Saqlanmoqda…' : initial ? 'O‘zgarishlarni saqlash' : 'Maqsad yaratish'}
        </Button>
        <Button disabled={busy} onClick={onCancel} variant="secondary">
          Bekor qilish
        </Button>
      </div>
    </form>
  );
}

export function GoalsScreen({ mode }: { mode: ApiMode }) {
  const [goals, setGoals] = useState<GoalSummary[]>([]);
  const [filter, setFilter] = useState<FilterTab>('all');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [success, setSuccess] = useState('');
  const [formMode, setFormMode] = useState<'create' | string | null>(null);
  const [detail, setDetail] = useState<GoalDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [confirmation, setConfirmation] = useState<GoalSummary | null>(null);
  const [busy, setBusy] = useState(false);

  const runMutation = useRef(createSubmissionGuard()).current;
  const mounted = useRef(true);
  const initialLoadStarted = useRef(false);
  const goalsRequestSequence = useRef(createRequestSequence()).current;
  const detailRequestSequence = useRef(createRequestSequence()).current;
  const confirmationDialog = useRef<HTMLElement | null>(null);

  async function loadGoals() {
    const request = goalsRequestSequence.next();
    setLoading(true);
    setLoadError('');
    try {
      const result = await api.listGoals({ limit: 50 });
      if (mounted.current && goalsRequestSequence.isCurrent(request)) setGoals(result.items);
    } catch (error) {
      if (mounted.current && goalsRequestSequence.isCurrent(request)) setLoadError(errorMessage(error));
    } finally {
      if (mounted.current && goalsRequestSequence.isCurrent(request)) setLoading(false);
    }
  }

  useEffect(() => {
    mounted.current = true;
    if (!initialLoadStarted.current) {
      initialLoadStarted.current = true;
      void loadGoals();
    }
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!confirmation || !confirmationDialog.current) return;
    const dialog = confirmationDialog.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusable = () =>
      Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      );
    focusable()[0]?.focus();
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setConfirmation(null);
      } else if (event.key === 'Tab') {
        const controls = focusable();
        const first = controls[0];
        const last = controls.at(-1);
        if (!first || !last) return;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    dialog.addEventListener('keydown', handleKeyDown);
    return () => {
      dialog.removeEventListener('keydown', handleKeyDown);
      previousFocus?.focus();
    };
  }, [confirmation]);

  async function mutate(action: () => Promise<unknown>, message: string) {
    await runMutation(async () => {
      setBusy(true);
      setLoadError('');
      setSuccess('');
      try {
        await action();
        setFormMode(null);
        setConfirmation(null);
        detailRequestSequence.next();
        setDetail(null);
        setSuccess(message);
        await loadGoals();
      } catch (error) {
        setLoadError(errorMessage(error));
      } finally {
        setBusy(false);
      }
    });
  }

  async function openDetail(goalId: string) {
    const request = detailRequestSequence.next();
    setDetailLoading(true);
    setLoadError('');
    try {
      const result = await api.getGoal(goalId);
      if (mounted.current && detailRequestSequence.isCurrent(request)) setDetail(result);
    } catch (error) {
      if (mounted.current && detailRequestSequence.isCurrent(request)) setLoadError(errorMessage(error));
    } finally {
      if (mounted.current && detailRequestSequence.isCurrent(request)) setDetailLoading(false);
    }
  }

  function closeDetail() {
    detailRequestSequence.next();
    setDetail(null);
    setDetailLoading(false);
  }

  const empty = isGoalListEmpty(loading, loadError, goals);
  const filteredGoals = filter === 'all' ? goals : goals.filter((goal) => goal.status === filter);
  const counts = {
    all: goals.length,
    active: goals.filter((g) => g.status === 'active').length,
    paused: goals.filter((g) => g.status === 'paused').length,
    completed: goals.filter((g) => g.status === 'completed').length,
  };

  return (
    <div className="space-y-5">
      <section className="goaly-page-banner">
        <div>
          <p className="goaly-page-banner-eyebrow">Rejalaringiz</p>
          <h1>Maqsadlar</h1>
          <p>Shaxsiy maqsadlaringizni yarating, yo‘nalishlar bo‘yicha kuzating va bosqichma-bosqich amalga oshiring.</p>
          {isDemoMode(mode) && (
            <div className="mt-3">
              <DemoLabel>Demo rejimi — o‘zgarishlar jonli saqlanadi</DemoLabel>
            </div>
          )}
        </div>

        <Button
          onClick={() => {
            setFormMode('create');
            setSuccess('');
          }}
          variant="primary"
        >
          <PlusIcon />
          <span>Yangi maqsad</span>
        </Button>
      </section>

      {!loading && goals.length > 0 && (
        <div aria-label="Maqsadlar filtri" className="goaly-pills-bar" role="group">
          {(
            [
              ['all', `Barchasi (${counts.all})`],
              ['active', `Faol (${counts.active})`],
              ['paused', `To‘xtatilgan (${counts.paused})`],
              ['completed', `Yakunlangan (${counts.completed})`],
            ] as const
          ).map(([key, label]) => (
            <button
              aria-pressed={filter === key}
              className={`goaly-pill-tab ${filter === key ? 'active' : ''}`}
              key={key}
              onClick={() => setFilter(key)}
              type="button"
            >
              {label}
            </button>
          ))}
        </div>
      )}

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
        <StatusBanner title="Xatolik yuz berdi" tone="danger">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{loadError}</span>
            <Button onClick={() => void loadGoals()} size="sm" variant="secondary">
              Qayta yuklash
            </Button>
          </div>
        </StatusBanner>
      )}

      {formMode && (
        <section className="goaly-card">
          <div className="goaly-card-heading">
            <h2>{formMode === 'create' ? 'Yangi maqsad yaratish' : 'Maqsadni tahrirlash'}</h2>
            <Button onClick={() => setFormMode(null)} size="sm" variant="ghost">
              Yopish
            </Button>
          </div>
          <GoalForm
            busy={busy}
            initial={formMode === 'create' ? undefined : goals.find((goal) => goal.id === formMode)}
            onCancel={() => setFormMode(null)}
            onSubmit={(values) =>
              mutate(
                () =>
                  formMode === 'create'
                    ? api.createGoal(values as CreateGoalInput)
                    : api.updateGoal(formMode, values as UpdateGoalRequest),
                formMode === 'create' ? 'Yangi maqsad muvaffaqiyatli yaratildi.' : 'Maqsad yangilandi.',
              )
            }
          />
        </section>
      )}

      {loading ? (
        <div aria-label="Maqsadlar yuklanmoqda" className="grid gap-4 lg:grid-cols-2" role="status">
          <Skeleton className="h-52 w-full" />
          <Skeleton className="h-52 w-full" />
        </div>
      ) : empty ? (
        <div className="goaly-card">
          <EmptyState
            action={
              <Button onClick={() => setFormMode('create')} variant="primary">
                <PlusIcon />
                <span>Birinchi maqsadni yaratish</span>
              </Button>
            }
            description="O‘qish, til o‘rganish, yugurish, jamg‘arma yoki biznes yo‘nalishida birinchi maqsadingizni yarating."
            icon={<TargetIcon className="size-5" />}
            title="Hali maqsad yo‘q"
          />
        </div>
      ) : filteredGoals.length === 0 ? (
        <div className="goaly-card">
          <EmptyState
            action={
              <Button onClick={() => setFilter('all')} size="sm" variant="secondary">
                Barcha maqsadlarni ko‘rish
              </Button>
            }
            compact
            description="Tanlangan filtr bo‘yicha maqsadlar topilmadi."
            title="Bu bo‘limda maqsad yo‘q"
          />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filteredGoals.map((goal) => {
            const accent = GOAL_TYPE_ACCENTS[goal.goal_type];
            const pct = clampProgress(goal.progress_percent);
            return (
              <article className="goaly-card flex flex-col justify-between gap-4" key={goal.id}>
                <div>
                  <div className="flex items-start gap-3.5">
                    <span aria-hidden="true" className={`goaly-goal-icon ${accent}`}>
                      <GoalCategoryIcon size="lg" type={goal.goal_type} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={statusTone(goal.status)}>{STATUS_LABELS[goal.status]}</Badge>
                        <Badge tone={paceTone(goal.pace_status)}>
                          {PACE_STATUS_LABELS[goal.pace_status]}
                        </Badge>
                        <Badge tone="neutral">{PRIORITY_LABELS[goal.priority]}</Badge>
                      </div>
                      <h2 className="mt-2 break-words text-lg font-bold text-[var(--goaly-text)]">
                        {goal.title}
                      </h2>
                      {goal.description && (
                        <p className="mt-1 line-clamp-2 text-sm text-[var(--goaly-text-secondary)]">
                          {goal.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-5">
                    <div className="mb-2 flex items-center justify-between text-xs font-semibold">
                      <span className="text-[var(--goaly-text-secondary)]">
                        {formatMetricValue(goal.current_value)} / {formatMetricValue(goal.target_value)}{' '}
                        {goal.unit}
                      </span>
                      <span className="tabular-nums text-[var(--goaly-text)]">{pct}%</span>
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
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--goaly-muted)]">
                    <span>
                      {GOAL_TYPE_LABELS[goal.goal_type]} · {goal.active_task_count} faol vazifa
                    </span>
                    <span>
                      {formatCompactDeadline(goal.deadline_date)} · {formatDaysRemaining(goal.days_remaining)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 border-t border-[var(--goaly-border)] pt-3.5">
                  <Button onClick={() => void openDetail(goal.id)} size="sm" variant="secondary">
                    Tafsilotlar
                  </Button>
                  <Button onClick={() => setFormMode(goal.id)} size="sm" variant="secondary">
                    Tahrirlash
                  </Button>
                  <Button onClick={() => setConfirmation(goal)} size="sm" variant="danger">
                    O‘chirish
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {(detailLoading || detail) && (
        <section aria-label="Maqsad tafsilotlari" className="goaly-card">
          {detailLoading ? (
            <Skeleton className="h-28 w-full" />
          ) : (
            detail && (
              <>
                <div className="goaly-card-heading">
                  <div>
                    <p className="text-xs font-semibold tracking-wider text-[var(--goaly-orange)] uppercase">
                      Maqsad tafsilotlari
                    </p>
                    <h2 className="mt-1">{detail.goal.title}</h2>
                  </div>
                  <Button onClick={closeDetail} size="sm" variant="ghost">
                    Yopish
                  </Button>
                </div>

                <div className="goaly-kpi-grid mb-5">
                  <div className="goaly-kpi-card">
                    <div>
                      <p className="goaly-kpi-label">Progress</p>
                      <p className="goaly-kpi-value">{Math.round(detail.metrics.progress_percent)}%</p>
                    </div>
                  </div>
                  <div className="goaly-kpi-card">
                    <div>
                      <p className="goaly-kpi-label">Qolgan muddat</p>
                      <p className="goaly-kpi-value">{detail.metrics.days_remaining} kun</p>
                    </div>
                  </div>
                  <div className="goaly-kpi-card">
                    <div>
                      <p className="goaly-kpi-label">Seriya</p>
                      <p className="goaly-kpi-value">{detail.metrics.streak_days} kun</p>
                    </div>
                  </div>
                </div>

                <h3 className="text-sm font-bold text-[var(--goaly-text)]">Bosqichlar (Milestones)</h3>
                {detail.milestones.length ? (
                  <ol className="mt-3 space-y-2">
                    {detail.milestones.map((milestone) => (
                      <li
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--goaly-border)] bg-[var(--goaly-surface)] px-4 py-3 text-sm"
                        key={milestone.id}
                      >
                        <div>
                          <p className="font-semibold text-[var(--goaly-text)]">{milestone.title}</p>
                          {milestone.target_date && (
                            <p className="mt-0.5 text-xs text-[var(--goaly-muted)]">
                              Muddat: {formatCompactDeadline(milestone.target_date)}
                            </p>
                          )}
                        </div>
                        <Badge tone={milestone.status === 'completed' ? 'success' : 'neutral'}>
                          {milestone.status === 'completed' ? 'Bajarildi' : 'Rejada'}
                        </Badge>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-2 text-sm text-[var(--goaly-muted)]">Bu maqsad uchun bosqichlar yo‘q.</p>
                )}
              </>
            )
          )}
        </section>
      )}

      {confirmation && (
        <div className="goaly-modal-backdrop" role="presentation">
          <section
            aria-describedby="delete-description"
            aria-labelledby="delete-title"
            aria-modal="true"
            className="goaly-modal-dialog"
            ref={confirmationDialog}
            role="dialog"
            tabIndex={-1}
          >
            <h2 className="text-lg font-bold text-[var(--goaly-text)]" id="delete-title">
              Maqsad o‘chirilsinmi?
            </h2>
            <p className="mt-2 text-sm text-[var(--goaly-text-secondary)]" id="delete-description">
              “{confirmation.title}” arxivlanadi. Bu amalni tasdiqlang.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Button
                loading={busy}
                onClick={() =>
                  void mutate(() => api.deleteGoal(confirmation.id), 'Maqsad arxivlandi.')
                }
                variant="danger"
              >
                {busy ? 'Kutib turing…' : 'O‘chirishni tasdiqlash'}
              </Button>
              <Button disabled={busy} onClick={() => setConfirmation(null)} variant="secondary">
                Bekor qilish
              </Button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
