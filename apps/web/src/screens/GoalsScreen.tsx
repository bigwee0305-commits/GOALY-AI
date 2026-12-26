import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import {
  createGoalSchema,
  updateGoalSchema,
  type CreateGoalInput,
  type CreateGoalResponse,
  type GoalDetailResponse,
  type GoalHorizon,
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
import {
  computeDateRangeForMonths,
  GOAL_HORIZON_LIST,
  inferGoalHorizon,
  PLAN_CATALOG,
  UZBEK_MONTHS_SHORT,
} from '../catalog/plan-catalog.js';
import { AiGoalInterviewSheet } from '../components/AiGoalInterviewSheet.js';
import { ChallengesSection } from '../components/ChallengesSection.js';
import { GoalVisualWidget } from '../components/GoalVisualWidget.js';
import { CheckCircleIcon, GoalCategoryIcon, PlusIcon, SparklesIcon, TargetIcon } from '../components/icons.js';
import { PlanCatalogSheet } from '../components/PlanCatalogSheet.js';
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
  type BadgeTone,
} from '../components/ui.js';
import { hapticImpact, hapticNotification, hapticSelection } from '../session/telegram-runtime.js';
import { shiftIsoDate } from './diary-model.js';
import { createRequestSequence, createSubmissionGuard, isGoalListEmpty } from './goals-model.js';
import {
  createIdempotencyKey,
  formatCompactDeadline,
  formatDaysRemaining,
  formatMetricValue,
  getLocalIsoDate,
  GOAL_TYPE_ACCENTS,
  GOAL_TYPE_LABELS,
  PACE_STATUS_LABELS,
  RECURRENCE_LABELS,
} from './home-model.js';

export type GoalsInitialIntent =
  | { kind: 'create' }
  | { kind: 'ai-create' }
  | { kind: 'challenges' }
  | { kind: 'detail'; goalId: string };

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
  reading: { unit: 'sahifa', metricMode: 'cumulative', direction: 'increase', start: 0, target: 300 },
  language: { unit: 'dars', metricMode: 'cumulative', direction: 'increase', start: 0, target: 30 },
  running: { unit: 'km', metricMode: 'cumulative', direction: 'increase', start: 0, target: 50 },
  savings: { unit: 'mln so‘m', metricMode: 'cumulative', direction: 'increase', start: 0, target: 5 },
  weight: { unit: 'kg', metricMode: 'measurement', direction: 'decrease', start: 80, target: 74 },
  business: { unit: 'vazifa', metricMode: 'cumulative', direction: 'increase', start: 0, target: 20 },
  custom: { unit: 'kun', metricMode: 'habit', direction: 'increase', start: 0, target: 30 },
};

interface GoalTemplate {
  id: string;
  label: string;
  title: string;
  description: string;
  goalType: GoalType;
  metricMode: MetricMode;
  direction: MetricDirection;
  unit: string;
  start: number;
  target: number;
  days: number;
}

const GOAL_TEMPLATES: GoalTemplate[] = [
  {
    id: 'book-30',
    label: '30 kunda 1 kitob',
    title: '30 kunda 1 ta kitob o‘qish',
    description: 'Har kuni kamida 10 sahifa mutolaa qilish',
    goalType: 'reading',
    metricMode: 'cumulative',
    direction: 'increase',
    unit: 'sahifa',
    start: 0,
    target: 300,
    days: 30,
  },
  {
    id: 'english-30',
    label: 'Ingliz tili (30 dars)',
    title: 'Ingliz tilidan 30 ta dars',
    description: 'Kunlik grammatika va yangi so‘zlar amaliyoti',
    goalType: 'language',
    metricMode: 'cumulative',
    direction: 'increase',
    unit: 'dars',
    start: 0,
    target: 30,
    days: 30,
  },
  {
    id: 'run-50',
    label: '50 km yugurish',
    title: 'Oylik 50 km yugurish',
    description: 'Haftada 3–4 marta muntazam yugurish',
    goalType: 'running',
    metricMode: 'cumulative',
    direction: 'increase',
    unit: 'km',
    start: 0,
    target: 50,
    days: 30,
  },
  {
    id: 'save-5m',
    label: 'Jamg‘arma (5 mln)',
    title: '5 mln so‘m jamg‘arish',
    description: 'Har hafta belgilangan miqdorni ajratib borish',
    goalType: 'savings',
    metricMode: 'cumulative',
    direction: 'increase',
    unit: 'mln so‘m',
    start: 0,
    target: 5,
    days: 60,
  },
  {
    id: 'habit-30',
    label: '30 kunlik odat',
    title: '30 kun izchil ishlash odati',
    description: 'Har kuni asosiy vazifani uzluksiz bajarish',
    goalType: 'custom',
    metricMode: 'habit',
    direction: 'increase',
    unit: 'kun',
    start: 0,
    target: 30,
    days: 30,
  },
];

const GOAL_TYPES: GoalType[] = ['reading', 'language', 'running', 'savings', 'weight', 'business', 'custom'];

type FilterTab = 'all' | 'active' | 'paused' | 'completed';

function cssVar(name: string, value: string | number): CSSProperties {
  return { [name]: value } as CSSProperties;
}

function errorMessage(error: unknown) {
  return getUserFacingErrorMessage(error, 'So‘rov bajarilmadi. Qayta urinib ko‘ring.');
}

function localToday(timezone = 'Asia/Tashkent') {
  return getLocalIsoDate(timezone);
}

function daysFromToday(days: number, timezone = 'Asia/Tashkent') {
  return shiftIsoDate(localToday(timezone), days);
}

function nextMonth(timezone = 'Asia/Tashkent') {
  return daysFromToday(30, timezone);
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

function computePlanPreview(params: {
  metricMode: MetricMode;
  direction: MetricDirection;
  startValue: number;
  targetValue: number;
  deadlineDate: string;
  unit: string;
  timezone?: string;
}): string | null {
  const startMs = Date.parse(`${localToday(params.timezone)}T00:00:00.000Z`);
  const endMs = Date.parse(`${params.deadlineDate}T00:00:00.000Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) return null;
  const days = Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1);
  if (params.metricMode === 'habit') {
    if (!Number.isFinite(params.targetValue) || params.targetValue < 1) return null;
    return `${days} kun · ${Math.round(params.targetValue)} kunlik odat + kunlik vazifa`;
  }
  if (params.metricMode === 'measurement') {
    return `${days} kun · haftalik o‘lchov vazifasi va nazorat bosqichlari`;
  }
  const delta = Math.abs(params.targetValue - params.startValue);
  if (!Number.isFinite(delta) || delta <= 0) return null;
  const perDay = Math.round((delta / days) * 100) / 100;
  return `${days} kun · kuniga ~${formatMetricValue(perDay)} ${params.unit || 'birlik'} + bosqichlar`;
}

function GoalForm({
  initial,
  timezone = 'Asia/Tashkent',
  onSubmit,
  onCancel,
  busy,
}: {
  initial?: GoalSummary;
  timezone?: string;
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
  const [target, setTarget] = useState(String(initial?.target_value ?? 300));
  const [priority, setPriority] = useState<GoalPriority>(initial?.priority ?? 'medium');
  const [horizon, setHorizon] = useState<GoalHorizon>(
    initial?.planning_config?.horizon ?? 'monthly',
  );
  const [selectedMonths, setSelectedMonths] = useState<number[]>(
    initial?.planning_config?.selected_months ?? [new Date().getMonth() + 1],
  );
  const [deadline, setDeadline] = useState(initial?.deadline_date ?? nextMonth(timezone));
  const [status, setStatus] = useState<GoalStatus>(initial?.status ?? 'active');
  const [autoPlan, setAutoPlan] = useState(true);
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState('');

  function toggleFormMonth(monthNum: number) {
    hapticSelection();
    setSelectedMonths((current) => {
      const next = current.includes(monthNum)
        ? current.length > 1
          ? current.filter((m) => m !== monthNum)
          : current
        : [...current, monthNum].sort((a, b) => a - b);
      const range = computeDateRangeForMonths(next);
      setDeadline(range.deadlineDate);
      return next;
    });
  }

  function selectType(nextType: GoalType) {
    hapticSelection();
    setGoalType(nextType);
    setActiveTemplateId(null);
    if (!initial) {
      const preset = GOAL_TYPE_DEFAULTS[nextType];
      setUnit(preset.unit);
      setMetricMode(preset.metricMode);
      setDirection(preset.direction);
      setStartValue(String(preset.start));
      setTarget(String(preset.target));
    }
  }

  function applyTemplate(template: GoalTemplate) {
    hapticSelection();
    setActiveTemplateId(template.id);
    setTitle(template.title);
    setDescription(template.description);
    setGoalType(template.goalType);
    setMetricMode(template.metricMode);
    setDirection(template.direction);
    setUnit(template.unit);
    setStartValue(String(template.start));
    setTarget(String(template.target));
    setDeadline(daysFromToday(template.days, timezone));
    setAutoPlan(true);
    setFieldError('');
  }

  const planPreview = !initial
    ? computePlanPreview({
        metricMode,
        direction: metricMode === 'habit' ? 'increase' : direction,
        startValue: metricMode === 'habit' ? 0 : Number(startValue),
        targetValue: Number(target),
        deadlineDate: deadline,
        unit: unit.trim() || 'birlik',
        timezone,
      })
    : null;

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
        hapticNotification('error');
        setFieldError(parsed.error.issues.map((issue) => issue.message).join(' '));
        return;
      }
      await onSubmit(parsed.data);
      return;
    }

    const effectiveStart = metricMode === 'habit' ? 0 : Number(startValue);
    const effectiveDirection: MetricDirection = metricMode === 'habit' ? 'increase' : direction;
    const monthRange = horizon === 'monthly' ? computeDateRangeForMonths(selectedMonths) : null;
    const parsed = createGoalSchema.safeParse({
      title,
      description: description || null,
      goal_type: goalType,
      metric_mode: metricMode,
      metric_direction: effectiveDirection,
      unit: unit.trim() || 'birlik',
      start_value: effectiveStart,
      target_value: Number(target),
      start_date: monthRange?.startDate ?? localToday(timezone),
      deadline_date: deadline,
      priority,
      planning_mode: 'rule-based',
      auto_plan: autoPlan,
      planning_config: {
        horizon,
        ...(horizon === 'monthly' ? { selected_months: selectedMonths } : {}),
        ...(horizon === 'daily'
          ? { daily_target: metricMode === 'habit' ? 1 : Number(target) }
          : {}),
      },
    });
    if (!parsed.success) {
      hapticNotification('error');
      setFieldError(parsed.error.issues.map((issue) => issue.message).join(' '));
      return;
    }
    await onSubmit(parsed.data);
  }

  return (
    <form className="mt-4 space-y-4" onSubmit={(event) => void submit(event)}>
      {!initial && (
        <>
          <div>
            <p className="mb-2 text-xs font-bold tracking-wide text-[var(--goaly-muted)] uppercase">
              Tezkor shablonlar (1 bosishda to‘ldirish)
            </p>
            <div className="goaly-chips-row">
              {GOAL_TEMPLATES.map((template) => (
                <button
                  aria-pressed={activeTemplateId === template.id}
                  className={`goaly-chip-btn ${activeTemplateId === template.id ? 'active' : ''}`}
                  key={template.id}
                  onClick={() => applyTemplate(template)}
                  type="button"
                >
                  <GoalCategoryIcon type={template.goalType} />
                  <span>{template.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-bold tracking-wide text-[var(--goaly-muted)] uppercase">
              Reja darajasi
            </p>
            <div className="goaly-chips-row">
              {GOAL_HORIZON_LIST.map((h) => (
                <button
                  aria-pressed={horizon === h.id}
                  className={`goaly-chip-btn ${horizon === h.id ? 'active' : ''}`}
                  key={h.id}
                  onClick={() => {
                    hapticSelection();
                    setHorizon(h.id);
                    if (h.id === 'monthly') {
                      const range = computeDateRangeForMonths(selectedMonths);
                      setDeadline(range.deadlineDate);
                    } else {
                      setDeadline(daysFromToday(h.defaultDays, timezone));
                    }
                  }}
                  type="button"
                >
                  {h.label}
                </button>
              ))}
            </div>
          </div>

          {horizon === 'monthly' && (
            <div className="rounded-3xl bg-[var(--goaly-bg-secondary)] p-4">
              <p className="mb-2 text-xs font-bold text-[var(--goaly-text)]">
                Oylarni tanlang ({selectedMonths.length} ta oy)
              </p>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                {UZBEK_MONTHS_SHORT.map((label, idx) => {
                  const m = idx + 1;
                  const active = selectedMonths.includes(m);
                  return (
                    <button
                      aria-pressed={active}
                      className={`goaly-month-pill ${active ? 'active' : ''}`}
                      key={label}
                      onClick={() => toggleFormMonth(m)}
                      type="button"
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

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
        </>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field htmlFor="goal-title" label="Maqsad nomi">
          <Input
            autoFocus
            id="goal-title"
            maxLength={120}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Masalan: 30 kunda 1 ta kitob o‘qish"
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
            min={initial ? undefined : localToday(timezone)}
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

      {!initial && (
        <div className="space-y-2.5">
          <div className="goaly-switch-row">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--goaly-text)]">
                Avtomatik reja (bosqichlar va vazifalar)
              </p>
              <p className="mt-0.5 text-xs text-[var(--goaly-muted)]">
                Yoqilsa, maqsad asosida kunlik/haftalik vazifalar va oraliq bosqichlar avtomatik yaratiladi.
              </p>
            </div>
            <button
              aria-checked={autoPlan}
              aria-label="Avtomatik reja tuzish"
              className="goaly-switch"
              onClick={() => {
                hapticSelection();
                setAutoPlan((prev) => !prev);
              }}
              role="switch"
              type="button"
            >
              <span aria-hidden="true" className="goaly-switch-thumb" />
            </button>
          </div>

          {autoPlan && planPreview && (
            <div className="goaly-plan-preview">
              <span>
                <strong>Reja taxmini:</strong> {planPreview}
              </span>
              <Badge tone="info">Avto-reja faol</Badge>
            </div>
          )}
        </div>
      )}

      {fieldError && <StatusBanner tone="danger">{fieldError}</StatusBanner>}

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

function GoalDetailSheet({
  detail,
  loading,
  busy,
  onClose,
  onEdit,
  onChangeStatus,
}: {
  detail: GoalDetailResponse | null;
  loading: boolean;
  busy: boolean;
  onClose: () => void;
  onEdit: (goalId: string) => void;
  onChangeStatus: (goalId: string, status: 'active' | 'paused' | 'completed') => Promise<void>;
}) {
  useTelegramBackButton(true, onClose);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const goal = detail?.goal;
  const accent = goal ? GOAL_TYPE_ACCENTS[goal.goal_type] : 'purple';
  const pct = detail ? clampProgress(detail.metrics.progress_percent) : 0;

  return (
    <div
      className="goaly-sheet-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="presentation"
    >
      <section aria-label="Maqsad tafsilotlari" aria-modal="true" className="goaly-sheet" role="dialog">
        <div aria-hidden="true" className="goaly-sheet-handle" />
        <div className="goaly-sheet-header">
          <div className="flex min-w-0 items-center gap-3">
            {goal && (
              <span aria-hidden="true" className={`goaly-goal-icon ${accent}`}>
                <GoalCategoryIcon size="lg" type={goal.goal_type} />
              </span>
            )}
            <div className="min-w-0">
              <p className="text-xs font-bold tracking-wider text-[var(--goaly-orange)] uppercase">
                Maqsad tafsilotlari
              </p>
              <h2 className="mt-0.5 truncate text-lg font-extrabold text-[var(--goaly-text)]">
                {loading ? 'Yuklanmoqda…' : (goal?.title ?? 'Maqsad')}
              </h2>
            </div>
          </div>
          <Button onClick={onClose} size="sm" variant="ghost">
            Yopish
          </Button>
        </div>

        <div className="goaly-sheet-body space-y-5">
          {loading || !detail || !goal ? (
            <div className="space-y-3" role="status">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={statusTone(goal.status)}>{STATUS_LABELS[goal.status]}</Badge>
                <Badge tone={paceTone(detail.metrics.pace_status)}>
                  {PACE_STATUS_LABELS[detail.metrics.pace_status]}
                </Badge>
                <Badge tone="neutral">{GOAL_TYPE_LABELS[goal.goal_type]}</Badge>
                <Badge tone="neutral">Muddat: {formatCompactDeadline(goal.deadline_date)}</Badge>
              </div>

              {goal.description && (
                <p className="text-sm leading-relaxed text-[var(--goaly-text-secondary)]">
                  {goal.description}
                </p>
              )}

              <div>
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

              <div className="goaly-kpi-grid">
                <div className="goaly-kpi-card">
                  <div>
                    <p className="goaly-kpi-label">Progress</p>
                    <p className="goaly-kpi-value">{pct}%</p>
                  </div>
                </div>
                <div className="goaly-kpi-card">
                  <div>
                    <p className="goaly-kpi-label">Qolgan muddat</p>
                    <p className="goaly-kpi-value">{formatDaysRemaining(detail.metrics.days_remaining)}</p>
                  </div>
                </div>
                <div className="goaly-kpi-card">
                  <div>
                    <p className="goaly-kpi-label">Seriya</p>
                    <p className="goaly-kpi-value">{detail.metrics.streak_days} kun</p>
                  </div>
                </div>
                {detail.metrics.required_daily_rate !== null && (
                  <div className="goaly-kpi-card">
                    <div>
                      <p className="goaly-kpi-label">Kunlik sur’at</p>
                      <p className="goaly-kpi-value">
                        {formatMetricValue(detail.metrics.required_daily_rate)} {goal.unit}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Quick status & edit actions */}
              <div className="flex flex-wrap gap-2">
                {goal.status === 'active' && (
                  <>
                    <Button
                      disabled={busy}
                      onClick={() => void onChangeStatus(goal.id, 'completed')}
                      size="sm"
                      variant="primary"
                    >
                      <CheckCircleIcon className="size-4" />
                      <span>Yakunlash</span>
                    </Button>
                    <Button
                      disabled={busy}
                      onClick={() => void onChangeStatus(goal.id, 'paused')}
                      size="sm"
                      variant="secondary"
                    >
                      To‘xtatish
                    </Button>
                  </>
                )}
                {goal.status === 'paused' && (
                  <Button
                    disabled={busy}
                    onClick={() => void onChangeStatus(goal.id, 'active')}
                    size="sm"
                    variant="primary"
                  >
                    Davom ettirish
                  </Button>
                )}
                {goal.status === 'completed' && (
                  <Button
                    disabled={busy}
                    onClick={() => void onChangeStatus(goal.id, 'active')}
                    size="sm"
                    variant="secondary"
                  >
                    Qayta faollashtirish
                  </Button>
                )}
                <Button
                  disabled={busy}
                  onClick={() => {
                    onClose();
                    onEdit(goal.id);
                  }}
                  size="sm"
                  variant="secondary"
                >
                  Tahrirlash
                </Button>
              </div>

              {/* Goal Tasks */}
              <div>
                <h3 className="text-sm font-bold text-[var(--goaly-text)]">
                  Vazifalar ({detail.tasks.length})
                </h3>
                {detail.tasks.length ? (
                  <ul className="mt-2.5 space-y-2">
                    {detail.tasks.map((task) => (
                      <li
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--goaly-border)] bg-[var(--goaly-surface)] px-3.5 py-2.5 text-sm"
                        key={task.id}
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[var(--goaly-text)]">{task.title}</p>
                          <p className="mt-0.5 text-xs text-[var(--goaly-muted)]">
                            {RECURRENCE_LABELS[task.recurrence_type]}
                            {task.target_amount !== null
                              ? ` · ${formatMetricValue(task.target_amount)} ${task.unit ?? goal.unit}`
                              : ''}
                          </p>
                        </div>
                        <Badge tone={task.status === 'completed' ? 'success' : 'accent'}>
                          {task.status === 'completed' ? 'Bajarildi' : 'Faol'}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-xs text-[var(--goaly-muted)]">
                    Bu maqsadga biriktirilgan vazifalar yo‘q.
                  </p>
                )}
              </div>

              {/* Milestones */}
              <div>
                <h3 className="text-sm font-bold text-[var(--goaly-text)]">
                  Bosqichlar ({detail.milestones.length})
                </h3>
                {detail.milestones.length ? (
                  <ol className="mt-2.5 space-y-2">
                    {detail.milestones.map((milestone) => (
                      <li
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--goaly-border)] bg-[var(--goaly-surface)] px-3.5 py-2.5 text-sm"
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
                  <p className="mt-2 text-xs text-[var(--goaly-muted)]">
                    Bu maqsad uchun bosqichlar yo‘q.
                  </p>
                )}
              </div>

              {/* Recent Check-ins */}
              {detail.recent_check_ins.length > 0 && (
                <div>
                  <h3 className="text-sm font-bold text-[var(--goaly-text)]">
                    So‘nggi qaydlar ({detail.recent_check_ins.length})
                  </h3>
                  <ul className="mt-2.5 space-y-2">
                    {detail.recent_check_ins.slice(0, 6).map((item) => (
                      <li
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--goaly-border)] bg-[var(--goaly-surface)] px-3.5 py-2.5 text-xs"
                        key={item.id}
                      >
                        <span className="font-semibold text-[var(--goaly-text)]">
                          {item.task_title_snapshot ?? goal.title}
                        </span>
                        <span className="tabular-nums text-[var(--goaly-muted)]">
                          {item.occurred_on}
                          {item.value_delta !== null
                            ? ` · +${formatMetricValue(item.value_delta)} ${goal.unit}`
                            : item.recorded_value !== null
                              ? ` · ${formatMetricValue(item.recorded_value)} ${goal.unit}`
                              : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}

export function GoalsScreen({
  mode,
  timezone = 'Asia/Tashkent',
  initialIntent,
  onIntentConsumed,
  onOverlayChange,
}: {
  mode: ApiMode;
  timezone?: string;
  initialIntent?: GoalsInitialIntent | null;
  onIntentConsumed?: () => void;
  onOverlayChange?: (active: boolean) => void;
}) {
  const { showToast } = useToast();
  const [goals, setGoals] = useState<GoalSummary[]>([]);
  const [sectionTab, setSectionTab] = useState<'plans' | 'challenges'>('plans');
  const [todayIsoDate, setTodayIsoDate] = useState(() => localToday(timezone));
  const [filter, setFilter] = useState<FilterTab>('all');
  const [horizonFilter, setHorizonFilter] = useState<GoalHorizon | 'all'>('all');
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [busyGoalId, setBusyGoalId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [success, setSuccess] = useState('');
  const [planNotices, setPlanNotices] = useState<string[]>([]);
  const [formMode, setFormMode] = useState<'create' | string | null>(null);
  const [aiInterviewOpen, setAiInterviewOpen] = useState(false);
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

  const sheetOpen = Boolean(detailLoading || detail);

  useTelegramBackButton(Boolean(formMode) && !sheetOpen && !confirmation, () => {
    setFormMode(null);
  });

  useEffect(() => {
    onOverlayChange?.(
      sheetOpen || Boolean(confirmation) || Boolean(formMode) || aiInterviewOpen || catalogOpen,
    );
    return () => onOverlayChange?.(false);
  }, [sheetOpen, confirmation, formMode, aiInterviewOpen, catalogOpen, onOverlayChange]);

  async function loadGoals() {
    const request = goalsRequestSequence.next();
    setLoading(true);
    setLoadError('');
    try {
      const result = await api.listGoals({ limit: 50 });
      if (mounted.current && goalsRequestSequence.isCurrent(request)) {
        setGoals(result.items);
        setTodayIsoDate(result.items[0]?.today_date ?? localToday(timezone));
      }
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
    function checkDayRollover() {
      const currentLocalDate = localToday(timezone);
      if (currentLocalDate !== todayIsoDate) {
        setTodayIsoDate(currentLocalDate);
        void loadGoals();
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
      mounted.current = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(interval);
    };
  }, [timezone, todayIsoDate]);

  useEffect(() => {
    if (!initialIntent) return;
    if (initialIntent.kind === 'create') {
      setSectionTab('plans');
      setFormMode('create');
      setSuccess('');
      onIntentConsumed?.();
    } else if (initialIntent.kind === 'ai-create') {
      setSectionTab('plans');
      setAiInterviewOpen(true);
      setSuccess('');
      onIntentConsumed?.();
    } else if (initialIntent.kind === 'challenges') {
      setSectionTab('challenges');
      onIntentConsumed?.();
    } else if (initialIntent.kind === 'detail') {
      setSectionTab('plans');
      void openDetail(initialIntent.goalId);
      onIntentConsumed?.();
    }
  }, [initialIntent]);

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

  async function mutate<T>(action: () => Promise<T>, message: string | ((result: T) => string)) {
    await runMutation(async () => {
      setBusy(true);
      setLoadError('');
      setSuccess('');
      setPlanNotices([]);
      try {
        const result = await action();
        const resolvedMessage = typeof message === 'function' ? message(result) : message;
        setFormMode(null);
        setConfirmation(null);
        detailRequestSequence.next();
        setDetail(null);
        setSuccess(resolvedMessage);
        hapticNotification('success');
        showToast(resolvedMessage, 'success');
        await loadGoals();
      } catch (error) {
        const msg = errorMessage(error);
        setLoadError(msg);
        hapticNotification('error');
        showToast(msg, 'error');
      } finally {
        setBusy(false);
      }
    });
  }

  async function openDetail(goalId: string) {
    hapticImpact('light');
    const request = detailRequestSequence.next();
    setDetailLoading(true);
    setLoadError('');
    try {
      const result = await api.getGoal(goalId);
      if (mounted.current && detailRequestSequence.isCurrent(request)) setDetail(result);
    } catch (error) {
      if (mounted.current && detailRequestSequence.isCurrent(request)) {
        const msg = errorMessage(error);
        setLoadError(msg);
        showToast(msg, 'error');
      }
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
  const statusFiltered = filter === 'all' ? goals : goals.filter((goal) => goal.status === filter);
  const filteredGoals =
    horizonFilter === 'all'
      ? statusFiltered
      : statusFiltered.filter((goal) => inferGoalHorizon(goal) === horizonFilter);
  const counts = {
    all: goals.length,
    active: goals.filter((g) => g.status === 'active').length,
    paused: goals.filter((g) => g.status === 'paused').length,
    completed: goals.filter((g) => g.status === 'completed').length,
  };

  async function handleQuickGoalIncrement(goal: GoalSummary, delta: number, label?: string) {
    await runMutation(async () => {
      setBusyGoalId(goal.id);
      setLoadError('');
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
          occurred_on: localToday(timezone),
          idempotency_key: createIdempotencyKey(),
        });
        const msg = label
          ? `${label} belgilandi!`
          : `“${goal.title}” +${formatMetricValue(delta)} ${goal.unit} qo‘shildi!`;
        hapticNotification('success');
        showToast(msg, 'success');
        await loadGoals();
      } catch (reason) {
        const msg = errorMessage(reason);
        setLoadError(msg);
        hapticNotification('error');
        showToast(msg, 'error');
      } finally {
        setBusyGoalId(null);
      }
    });
  }

  return (
    <div className="space-y-5">
      <section className="goaly-page-banner">
        <div>
          <p className="goaly-page-banner-eyebrow">Rejalaringiz</p>
          <h1>Maqsadlar</h1>
          <p>Kunlikdan oliy maqsadgacha — 100 ta tayyor reja yoki AI bilan shaxsiy reja tuzing.</p>
          {isDemoMode(mode) && (
            <div className="mt-3">
              <DemoLabel>Demo rejimi — o‘zgarishlar jonli saqlanadi</DemoLabel>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => {
              hapticImpact('light');
              setCatalogOpen(true);
              setSuccess('');
            }}
            variant="primary"
          >
            <TargetIcon className="size-4" />
            <span>{PLAN_CATALOG.length} ta reja katalogi</span>
          </Button>
          <Button
            onClick={() => {
              hapticImpact('light');
              setAiInterviewOpen(true);
              setSuccess('');
            }}
            variant="secondary"
          >
            <SparklesIcon />
            <span>AI bilan</span>
          </Button>
          <Button
            onClick={() => {
              hapticImpact('light');
              setFormMode('create');
              setSuccess('');
            }}
            variant="secondary"
          >
            <PlusIcon />
            <span>Qo‘lda</span>
          </Button>
        </div>
      </section>

      {/* Top Section Switcher: My Plans vs Buddy Challenges */}
      <div className="goaly-pills-bar" role="tablist" aria-label="Maqsadlar bo‘limi">
        <button
          aria-selected={sectionTab === 'plans'}
          className={`goaly-pill-tab flex-1 ${sectionTab === 'plans' ? 'active' : ''}`}
          onClick={() => {
            hapticSelection();
            setSectionTab('plans');
          }}
          role="tab"
          type="button"
        >
          🎯 Rejalarim ({goals.length})
        </button>
        <button
          aria-selected={sectionTab === 'challenges'}
          className={`goaly-pill-tab flex-1 ${sectionTab === 'challenges' ? 'active' : ''}`}
          onClick={() => {
            hapticSelection();
            setSectionTab('challenges');
          }}
          role="tab"
          type="button"
        >
          🤝 Do‘stlar bilan Challenge
        </button>
      </div>

      {sectionTab === 'challenges' ? (
        <ChallengesSection />
      ) : (
        <>
      {/* 5 Horizon Filter Tabs */}
      <div aria-label="Muddat darajasi filtri" className="goaly-pills-bar" role="group">
        <button
          aria-pressed={horizonFilter === 'all'}
          className={`goaly-pill-tab ${horizonFilter === 'all' ? 'active' : ''}`}
          onClick={() => {
            hapticSelection();
            setHorizonFilter('all');
          }}
          type="button"
        >
          Barcha daraja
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
            {h.label}
          </button>
        ))}
      </div>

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

      {planNotices.length > 0 && (
        <StatusBanner title="Reja bo‘yicha eslatma" tone="info">
          <ul className="list-inside list-disc space-y-1 text-xs">
            {planNotices.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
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
            timezone={timezone}
            onSubmit={(values) =>
              formMode === 'create'
                ? mutate<CreateGoalResponse>(
                    async () => {
                      const created = await api.createGoal(values as CreateGoalInput);
                      if (created.notices?.length) setPlanNotices(created.notices);
                      return created;
                    },
                    (created) => {
                      const taskCount = created.tasks.length;
                      const msCount = created.milestones.length;
                      return taskCount > 0 || msCount > 0
                        ? `Maqsad yaratildi: ${taskCount} ta vazifa va ${msCount} ta bosqich qo‘shildi.`
                        : 'Yangi maqsad muvaffaqiyatli yaratildi.';
                    },
                  )
                : mutate(
                    () => api.updateGoal(formMode, values as UpdateGoalRequest),
                    'Maqsad yangilandi.',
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
            description="O‘qish, til o‘rganish, yugurish, jamg‘arma yoki biznes yo‘nalishida birinchi maqsadingizni yarating — kunlik vazifalar avtomatik tuziladi."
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
          {filteredGoals.map((goal) => (
            <div className="flex flex-col gap-2" key={goal.id}>
              <GoalVisualWidget
                busy={busyGoalId === goal.id}
                goal={goal}
                onOpenGoal={(id) => void openDetail(id)}
                onQuickIncrement={handleQuickGoalIncrement}
                timezone={timezone}
                todayDate={todayIsoDate}
              />
              <div className="flex flex-wrap gap-2 px-1">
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
            </div>
          ))}
        </div>
      )}
        </>
      )}

      {catalogOpen && (
        <PlanCatalogSheet
          initialHorizon={horizonFilter}
          onClose={() => setCatalogOpen(false)}
          onCreated={async (created) => {
            setSuccess(`Yangi reja qo‘shildi: “${created.goal.title}”.`);
            await loadGoals();
          }}
          timezone={timezone}
        />
      )}

      {aiInterviewOpen && (
        <AiGoalInterviewSheet
          onClose={() => setAiInterviewOpen(false)}
          onSaved={async (created) => {
            if (created.notices?.length) setPlanNotices(created.notices);
            setSuccess(
              `AI reja saqlandi: “${created.goal.title}” (${created.tasks.length} ta vazifa, ${created.milestones.length} ta bosqich).`,
            );
            await loadGoals();
          }}
        />
      )}

      {sheetOpen && (
        <GoalDetailSheet
          busy={busy}
          detail={detail}
          loading={detailLoading}
          onChangeStatus={(goalId, nextStatus) =>
            mutate(
              () => api.updateGoal(goalId, { status: nextStatus }),
              nextStatus === 'completed'
                ? 'Tabriklaymiz! Maqsad yakunlandi.'
                : nextStatus === 'paused'
                  ? 'Maqsad vaqtincha to‘xtatildi.'
                  : 'Maqsad yana faollashtirildi.',
            )
          }
          onClose={closeDetail}
          onEdit={(goalId) => setFormMode(goalId)}
        />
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
