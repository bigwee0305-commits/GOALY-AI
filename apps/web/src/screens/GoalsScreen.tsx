import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  createGoalSchema,
  updateGoalSchema,
  type CreateGoalInput,
  type GoalDetailResponse,
  type GoalPriority,
  type GoalStatus,
  type GoalSummary,
  type UpdateGoalRequest,
} from '@goaly/shared';
import { api } from '../api/index.js';
import { getUserFacingErrorMessage } from '../api/errors.js';
import type { ApiMode } from '../api/client.js';
import { DemoLabel, PageHeading, ProgressBar, SurfaceCard } from '../components/ui.js';
import { createRequestSequence, createSubmissionGuard, isGoalListEmpty } from './goals-model.js';

const PRIORITY_LABELS: Record<GoalPriority, string> = { low: 'Past', medium: 'O‘rta', high: 'Yuqori' };
const TYPE_LABELS: Record<GoalSummary['goal_type'], string> = {
  savings: 'Jamg‘arma', reading: 'O‘qish', weight: 'Vazn', language: 'Til',
  running: 'Yugurish', business: 'Biznes', custom: 'Boshqa',
};

function errorMessage(error: unknown) {
  return getUserFacingErrorMessage(error, 'So‘rov bajarilmadi. Qayta urinib ko‘ring.');
}

function today() { return new Date().toISOString().slice(0, 10); }
function nextMonth() {
  const date = new Date();
  date.setMonth(date.getMonth() + 1);
  return date.toISOString().slice(0, 10);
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
  const [priority, setPriority] = useState<GoalPriority>(initial?.priority ?? 'medium');
  const [target, setTarget] = useState(String(initial?.target_value ?? 12));
  const [deadline, setDeadline] = useState(initial?.deadline_date ?? nextMonth());
  const [status, setStatus] = useState<GoalStatus>(initial?.status ?? 'active');
  const [fieldError, setFieldError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldError('');
    if (initial) {
      const parsed = updateGoalSchema.safeParse({ title, description: description || null, priority, target_value: Number(target), deadline_date: deadline, status });
      if (!parsed.success) {
        setFieldError(parsed.error.issues.map((issue) => issue.message).join(' '));
        return;
      }
      await onSubmit(parsed.data);
      return;
    }
    const parsed = createGoalSchema.safeParse({
      title,
      description: description || null,
      goal_type: 'reading',
      metric_mode: 'cumulative',
      metric_direction: 'increase',
      unit: 'kitob',
      start_value: 0,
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

  const inputClass = 'mt-1 min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/20';
  return (
    <form className="mt-4 space-y-4" onSubmit={(event) => void submit(event)}>
      <label className="block text-sm font-medium text-slate-300">
        Maqsad nomi
        <input autoFocus className={inputClass} maxLength={120} onChange={(event) => setTitle(event.target.value)} required value={title} />
      </label>
      <label className="block text-sm font-medium text-slate-300">
        Qisqa tavsif
        <textarea className={`${inputClass} min-h-20`} maxLength={1000} onChange={(event) => setDescription(event.target.value)} value={description} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-slate-300">
          Muhimlik
          <select className={inputClass} onChange={(event) => setPriority(event.target.value as GoalPriority)} value={priority}>
            {Object.entries(PRIORITY_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        {initial ? (
          <label className="block text-sm font-medium text-slate-300">
            Maqsad holati
            <select className={inputClass} onChange={(event) => setStatus(event.target.value as GoalStatus)} value={status}>
              <option value="active">Faol</option><option value="paused">To‘xtatilgan</option><option value="completed">Yakunlangan</option>
            </select>
          </label>
        ) : (
          <label className="block text-sm font-medium text-slate-300">
            Rejadagi qiymat
            <input className={inputClass} inputMode="decimal" min="1" onChange={(event) => setTarget(event.target.value)} required type="number" value={target} />
          </label>
        )}
      </div>
      {initial && (
        <label className="block text-sm font-medium text-slate-300">
          Tugash sanasi
          <input className={inputClass} onChange={(event) => setDeadline(event.target.value)} required type="date" value={deadline} />
        </label>
      )}
      {!initial && (
        <label className="block text-sm font-medium text-slate-300">
          Tugash sanasi
          <input className={inputClass} min={today()} onChange={(event) => setDeadline(event.target.value)} required type="date" value={deadline} />
        </label>
      )}
      {fieldError && <p className="text-sm text-rose-300" role="alert">{fieldError}</p>}
      <div className="flex flex-wrap gap-3 pt-1">
        <button className="min-h-11 rounded-xl bg-emerald-400 px-4 py-2 text-sm font-semibold text-slate-950 disabled:cursor-wait disabled:opacity-60" disabled={busy} type="submit">
          {busy ? 'Saqlanmoqda…' : initial ? 'O‘zgarishlarni saqlash' : 'Maqsad yaratish'}
        </button>
        <button className="min-h-11 rounded-xl border border-slate-700 px-4 py-2 text-sm font-medium text-slate-200 disabled:opacity-60" disabled={busy} onClick={onCancel} type="button">Bekor qilish</button>
      </div>
    </form>
  );
}

export function GoalsScreen({ mode }: { mode: ApiMode }) {
  const [goals, setGoals] = useState<GoalSummary[]>([]);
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
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!confirmation || !confirmationDialog.current) return;
    const dialog = confirmationDialog.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusable = () => Array.from(dialog.querySelectorAll<HTMLElement>(
      'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
    ));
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
  return (
    <>
      <PageHeading eyebrow="Rejalaringiz" title="Maqsadlar" description="Maqsadlaringizni yarating, kuzating va kerak bo‘lsa yangilang." />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        {mode !== 'telegram' ? <DemoLabel>Demo rejimi — sintetik ma’lumot, o‘zgarishlar faqat xotirada</DemoLabel> : <span className="text-xs text-slate-500">Ma’lumotlar Telegram sessiyangiz orqali yuklanadi.</span>}
        <button className="min-h-11 rounded-xl bg-emerald-400 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300" onClick={() => { setFormMode('create'); setSuccess(''); }} type="button">+ Yangi maqsad</button>
      </div>
      {success && <p className="mb-4 rounded-xl border border-emerald-900 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200" role="status">{success}</p>}
      {loadError && <div className="mb-4 rounded-xl border border-rose-900 bg-rose-950/30 p-4" role="alert"><p className="text-sm text-rose-200">{loadError}</p><button className="mt-3 text-sm font-semibold text-rose-100 underline" onClick={() => void loadGoals()} type="button">Qayta yuklash</button></div>}

      {formMode && (
        <SurfaceCard className="mb-5">
          <h2 className="text-lg font-semibold text-white">{formMode === 'create' ? 'Yangi maqsad' : 'Maqsadni tahrirlash'}</h2>
          <GoalForm
            busy={busy}
            initial={formMode === 'create' ? undefined : goals.find((goal) => goal.id === formMode)}
            onCancel={() => setFormMode(null)}
            onSubmit={(values) => mutate(
              () => formMode === 'create'
                ? api.createGoal(values as CreateGoalInput)
                : api.updateGoal(formMode, values as UpdateGoalRequest),
              formMode === 'create' ? 'Maqsad yaratildi.' : 'Maqsad yangilandi.',
            )}
          />
        </SurfaceCard>
      )}

      {loading ? <p className="py-10 text-center text-sm text-slate-400" role="status">Maqsadlar yuklanmoqda…</p> : empty ? (
        <SurfaceCard className="border-dashed py-10 text-center sm:py-14">
          <h2 className="text-lg font-semibold text-white">Hali maqsad yo‘q</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-400">Birinchi maqsadingizni yarating. Yangi maqsad hozircha o‘qish yo‘nalishida yaratiladi.</p>
        </SurfaceCard>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {goals.map((goal) => (
            <SurfaceCard key={goal.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0"><p className="text-xs font-medium text-emerald-300">{TYPE_LABELS[goal.goal_type]}</p><h2 className="mt-2 break-words text-lg font-semibold text-white">{goal.title}</h2></div>
                <span className="shrink-0 rounded-full border border-slate-700 px-2.5 py-1 text-xs text-slate-300">{PRIORITY_LABELS[goal.priority]}</span>
              </div>
              {goal.description && <p className="mt-2 line-clamp-2 text-sm text-slate-400">{goal.description}</p>}
              <div className="mt-5"><div className="mb-2 flex justify-between text-xs text-slate-400"><span>Jarayon</span><span>{goal.progress_percent}%</span></div><ProgressBar label={`${goal.title} jarayoni`} value={goal.progress_percent} /></div>
              <p className="mt-3 text-xs text-slate-500">Maqsad: {goal.target_value} {goal.unit} · {goal.active_task_count} faol vazifa</p>
              <div className="mt-5 flex flex-wrap gap-2">
                <button className="min-h-10 rounded-lg border border-slate-700 px-3 text-sm text-slate-200 hover:border-emerald-400" onClick={() => void openDetail(goal.id)} type="button">Tafsilotlar</button>
                <button className="min-h-10 rounded-lg border border-slate-700 px-3 text-sm text-slate-200 hover:border-emerald-400" onClick={() => setFormMode(goal.id)} type="button">Tahrirlash</button>
                <button className="min-h-10 rounded-lg border border-rose-900/80 px-3 text-sm text-rose-200 hover:border-rose-500" onClick={() => setConfirmation(goal)} type="button">O‘chirish</button>
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}

      {(detailLoading || detail) && <SurfaceCard className="mt-5" aria-label="Maqsad tafsilotlari">
        {detailLoading ? <p role="status">Tafsilotlar yuklanmoqda…</p> : detail && <><div className="flex items-start justify-between gap-3"><div><p className="text-xs text-emerald-300">Maqsad tafsilotlari</p><h2 className="mt-1 text-lg font-semibold text-white">{detail.goal.title}</h2></div><button aria-label="Tafsilotlarni yopish" className="rounded-lg px-3 py-2 text-slate-300 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-emerald-400" onClick={closeDetail} type="button">Yopish</button></div><h3 className="mt-5 text-sm font-semibold text-slate-200">Bosqichlar</h3>{detail.milestones.length ? <ol className="mt-2 space-y-2">{detail.milestones.map((milestone) => <li className="flex justify-between gap-3 rounded-xl bg-slate-950/70 px-3 py-3 text-sm" key={milestone.id}><span>{milestone.title}</span><span className="text-slate-400">{milestone.status === 'completed' ? 'Bajarildi' : 'Rejada'}</span></li>)}</ol> : <p className="mt-2 text-sm text-slate-400">Bu maqsad uchun bosqichlar yo‘q.</p>}</>}
      </SurfaceCard>}

      {confirmation && <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" role="presentation"><section ref={confirmationDialog} aria-describedby="delete-description" aria-labelledby="delete-title" aria-modal="true" className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-xl" role="dialog" tabIndex={-1}><h2 className="text-lg font-semibold text-white" id="delete-title">Maqsad o‘chirilsinmi?</h2><p className="mt-2 text-sm text-slate-300" id="delete-description">“{confirmation.title}” arxivlanadi. Bu amalni tasdiqlang.</p><div className="mt-5 flex flex-wrap gap-3"><button className="min-h-11 rounded-xl bg-rose-500 px-4 font-semibold text-white disabled:opacity-60" disabled={busy} onClick={() => void mutate(() => api.deleteGoal(confirmation.id), 'Maqsad o‘chirildi.')} type="button">{busy ? 'Kutib turing…' : 'O‘chirishni tasdiqlash'}</button><button className="min-h-11 rounded-xl border border-slate-700 px-4 text-sm text-slate-200" disabled={busy} onClick={() => setConfirmation(null)} type="button">Bekor qilish</button></div></section></div>}
    </>
  );
}
