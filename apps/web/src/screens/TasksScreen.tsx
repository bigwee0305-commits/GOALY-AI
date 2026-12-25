import { useEffect, useRef, useState, type FormEvent } from 'react';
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
import { api } from '../api/index.js';
import type { ApiMode } from '../api/client.js';
import { getUserFacingErrorMessage } from '../api/errors.js';
import { DemoLabel, PageHeading, SurfaceCard } from '../components/ui.js';
import { createRequestSequence, createSubmissionGuard } from './goals-model.js';
import { getTasksViewState, getTodayTaskState } from './tasks-model.js';

function getErrorMessage(error: unknown) {
  return getUserFacingErrorMessage(error, 'So‘rov bajarilmadi. Qayta urinib ko‘ring.');
}

function today() { return new Date().toISOString().slice(0, 10); }
function statusLabel(status: CheckInStatus) {
  return status === 'done' ? 'Bajarildi' : status === 'partial' ? 'Qisman bajarildi' : 'O‘tkazib yuborildi';
}

function CheckInForm({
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
  const [goalId, setGoalId] = useState(task?.goal_id ?? goals[0]?.id ?? '');
  const [status, setStatus] = useState<CheckInStatus>(initialStatus);
  const [value, setValue] = useState(task?.target_amount ? String(task.target_amount) : '');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const selectedGoal = goals.find((goal) => goal.id === goalId);
  const mode: MetricMode = task?.goal_id === goalId ? task.progress_mode : selectedGoal?.metric_mode ?? 'habit';
  const unit = task?.goal_id === goalId ? task.unit ?? selectedGoal?.unit : selectedGoal?.unit;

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
      idempotency_key: globalThis.crypto.randomUUID(),
    } satisfies CreateCheckInInput;
    const parsed = createModeScopedCheckInSchema(mode).safeParse(input);
    if (!parsed.success) {
      setError(parsed.error.issues.map((issue) => issue.message).join(' '));
      return;
    }
    await onSubmit(goalId, parsed.data);
  }

  const allowedStatuses: CheckInStatus[] = mode === 'measurement' ? ['done', 'skipped'] : ['done', 'partial', 'skipped'];
  const inputClass = 'mt-1 min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/20';
  return (
    <SurfaceCard className="mb-5" aria-label="Progress check-in shakli">
      <h2 className="text-lg font-semibold text-white">Progress qaydi</h2>
      {!task && (
        <label className="mt-4 block text-sm font-medium text-slate-300">
          Maqsad
          <select className={inputClass} onChange={(event) => setGoalId(event.target.value)} value={goalId}>
            {goals.map((goal) => <option key={goal.id} value={goal.id}>{goal.title} · {goal.unit}</option>)}
          </select>
        </label>
      )}
      <form className="mt-4 space-y-4" onSubmit={(event) => void submit(event)}>
        <p className="text-xs text-slate-400">Kirish turi: {mode === 'cumulative' ? 'yig‘iluvchi qiymat' : mode === 'measurement' ? 'o‘lchov' : 'odat'}</p>
        <label className="block text-sm font-medium text-slate-300">
          Holat
          <select className={inputClass} onChange={(event) => setStatus(event.target.value as CheckInStatus)} value={status}>
            {allowedStatuses.map((option) => <option key={option} value={option}>{statusLabel(option)}</option>)}
          </select>
        </label>
        {mode === 'cumulative' && status !== 'skipped' && (
          <label className="block text-sm font-medium text-slate-300">
            Qo‘shilgan qiymat ({unit})
            <input className={inputClass} inputMode="decimal" min="0.01" onChange={(event) => setValue(event.target.value)} required type="number" value={value} />
          </label>
        )}
        {mode === 'measurement' && status === 'done' && (
          <label className="block text-sm font-medium text-slate-300">
            Qayd etilgan qiymat ({unit})
            <input className={inputClass} inputMode="decimal" onChange={(event) => setValue(event.target.value)} required type="number" value={value} />
          </label>
        )}
        <label className="block text-sm font-medium text-slate-300">
          Izoh (ixtiyoriy)
          <textarea className={`${inputClass} min-h-20`} maxLength={300} onChange={(event) => setNote(event.target.value)} value={note} />
        </label>
        {error && <p className="text-sm text-rose-300" role="alert">{error}</p>}
        <div className="flex flex-wrap gap-3">
          <button className="min-h-11 rounded-xl bg-emerald-400 px-4 text-sm font-semibold text-slate-950 disabled:opacity-60" disabled={busy || !goals.length} type="submit">{busy ? 'Saqlanmoqda…' : 'Qaydni saqlash'}</button>
          <button className="min-h-11 rounded-xl border border-slate-700 px-4 text-sm text-slate-200" disabled={busy} onClick={onCancel} type="button">Bekor qilish</button>
        </div>
      </form>
    </SurfaceCard>
  );
}

export function TasksScreen({ mode }: { mode: ApiMode }) {
  const [todayTasks, setTodayTasks] = useState<TodayTasksResponse | null>(null);
  const [goals, setGoals] = useState<GoalSummary[]>([]);
  const [recentCheckIns, setRecentCheckIns] = useState<CheckIn[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [success, setSuccess] = useState('');
  const [formTask, setFormTask] = useState<TodayTaskItem | undefined>();
  const [formOpen, setFormOpen] = useState(false);
  const [initialStatus, setInitialStatus] = useState<CheckInStatus>('done');
  const [busy, setBusy] = useState(false);
  const runMutation = useRef(createSubmissionGuard()).current;
  const mounted = useRef(true);
  const initialLoadStarted = useRef(false);
  const refreshSequence = useRef(createRequestSequence()).current;

  async function refresh() {
    const request = refreshSequence.next();
    setLoading(true);
    setLoadError('');
    try {
      const [taskResult, goalResult] = await Promise.all([api.getTodayTasks(), api.listGoals({ limit: 50 })]);
      if (mounted.current && refreshSequence.isCurrent(request)) {
        setTodayTasks(taskResult);
        setGoals(goalResult.items);
      }
    } catch (error) {
      if (mounted.current && refreshSequence.isCurrent(request)) setLoadError(getErrorMessage(error));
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
    return () => { mounted.current = false; };
  }, []);

  function openCheckIn(task: TodayTaskItem | undefined, status: CheckInStatus) {
    setFormTask(task);
    setInitialStatus(status);
    setFormOpen(true);
    setSuccess('');
  }

  async function submitCheckIn(goalId: string, input: CreateCheckInInput) {
    await runMutation(async () => {
      setBusy(true);
      setLoadError('');
      setSuccess('');
      try {
        await api.createCheckIn(goalId, input);
        setFormOpen(false);
        setFormTask(undefined);
        setSuccess('Progress qaydi saqlandi.');
        await refresh();
        const goalDetail = await api.getGoal(goalId);
        if (mounted.current) setRecentCheckIns(goalDetail.recent_check_ins);
      } catch (error) {
        setLoadError(getErrorMessage(error));
      } finally {
        setBusy(false);
      }
    });
  }

  const viewState = getTasksViewState(loading, loadError, todayTasks?.items.length ?? 0);
  const empty = viewState === 'empty';
  return (
    <>
      <PageHeading eyebrow="Bugungi reja" title="Vazifalar" description="Bugungi qadamlaringizni bajaring va progressni qayd eting." />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        {mode !== 'telegram' ? <DemoLabel>Demo rejimi — sintetik ma’lumot, qaydlar faqat xotirada</DemoLabel> : <span className="text-xs text-slate-500">Vaqt mintaqasi: {todayTasks?.timezone ?? '—'}</span>}
        <button className="min-h-11 rounded-xl bg-emerald-400 px-4 text-sm font-semibold text-slate-950 hover:bg-emerald-300" disabled={!goals.length} onClick={() => openCheckIn(undefined, 'done')} type="button">+ Progress qaydi</button>
      </div>
      {success && <p className="mb-4 rounded-xl border border-emerald-900 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200" role="status">{success}</p>}
      {loadError && <div className="mb-4 rounded-xl border border-rose-900 bg-rose-950/30 p-4" role="alert"><p className="text-sm text-rose-200">{loadError}</p><button className="mt-3 text-sm font-semibold text-rose-100 underline" onClick={() => void refresh()} type="button">Qayta yuklash</button></div>}
      {formOpen && <CheckInForm busy={busy} goals={goals} initialStatus={initialStatus} occurredOn={todayTasks?.date ?? today()} onCancel={() => { setFormOpen(false); setFormTask(undefined); }} onSubmit={submitCheckIn} task={formTask} />}

      {viewState === 'loading' ? <p className="py-10 text-center text-sm text-slate-400" role="status">Bugungi vazifalar yuklanmoqda…</p> : viewState === 'error' ? null : empty ? (
        <SurfaceCard className="border-dashed py-10 text-center"><h2 className="text-lg font-semibold text-white">Bugun uchun vazifa yo‘q</h2><p className="mt-2 text-sm text-slate-400">Faol rejangizdagi bugungi vazifalar shu yerda ko‘rinadi.</p></SurfaceCard>
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <SurfaceCard><p className="text-sm text-slate-400">Bugungi vazifalar</p><p className="mt-2 text-2xl font-semibold text-white">{todayTasks?.summary.total ?? 0}</p></SurfaceCard>
            <SurfaceCard><p className="text-sm text-slate-400">Bajarilgan</p><p className="mt-2 text-2xl font-semibold text-emerald-300">{todayTasks?.summary.completed ?? 0}</p></SurfaceCard>
            <SurfaceCard><p className="text-sm text-slate-400">Qolgan</p><p className="mt-2 text-2xl font-semibold text-white">{todayTasks?.summary.remaining ?? 0}</p></SurfaceCard>
          </div>
          <div className="space-y-3">
            {todayTasks?.items.map((task) => {
              const taskState = getTodayTaskState(task);
              return <SurfaceCard key={task.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0"><p className="text-xs text-emerald-300">{task.goal_title}</p><h2 className="mt-1 text-base font-semibold text-white">{task.title}</h2><p className="mt-2 text-xs text-slate-500">Reja sanasi: {todayTasks.date}{task.due_date ? ` · muddat: ${task.due_date}` : ''}</p></div>
                  <span className={`rounded-full px-2.5 py-1 text-xs ${taskState === 'completed' ? 'bg-emerald-950 text-emerald-200' : taskState === 'skipped' ? 'bg-amber-950 text-amber-200' : 'bg-slate-800 text-slate-300'}`}>{taskState === 'completed' ? 'Bajarildi' : taskState === 'skipped' ? 'O‘tkazib yuborildi' : 'Kutilmoqda'}</span>
                </div>
                {task.progress_mode === 'cumulative' && task.target_amount !== null && <p className="mt-3 text-xs text-slate-400">Progress: {task.today_total_delta} / {task.target_amount} {task.unit}</p>}
                {task.today_check_ins.length > 0 && <ul aria-label="Bugungi check-inlar" className="mt-3 space-y-1 border-t border-slate-800 pt-3">{task.today_check_ins.map((item) => <li className="text-xs text-slate-400" key={item.id}>{statusLabel(item.status)}{item.value_delta !== null ? ` · ${item.value_delta} ${task.unit ?? ''}` : ''}{item.note ? ` · ${item.note}` : ''}</li>)}</ul>}
                <div className="mt-4 flex flex-wrap gap-2"><button className="min-h-10 rounded-lg border border-emerald-800 px-3 text-sm text-emerald-200 hover:border-emerald-400" onClick={() => openCheckIn(task, 'done')} type="button">Progress kiritish</button><button className="min-h-10 rounded-lg border border-slate-700 px-3 text-sm text-slate-300 hover:border-slate-500" onClick={() => openCheckIn(task, 'skipped')} type="button">O‘tkazib yuborish</button></div>
              </SurfaceCard>;
            })}
          </div>
        </>
      )}
      {recentCheckIns.length > 0 && <SurfaceCard className="mt-5"><h2 className="text-base font-semibold text-white">So‘nggi progress qaydlari</h2><ul className="mt-3 space-y-2">{recentCheckIns.slice(0, 5).map((item) => <li className="flex flex-wrap justify-between gap-2 border-t border-slate-800 pt-2 text-sm" key={item.id}><span className="text-slate-300">{item.task_title_snapshot ?? 'Maqsad progressi'} · {statusLabel(item.status)}</span><span className="text-slate-500">{item.occurred_on}{item.value_delta !== null ? ` · ${item.value_delta}` : item.recorded_value !== null ? ` · ${item.recorded_value}` : ''}</span></li>)}</ul></SurfaceCard>}
    </>
  );
}
