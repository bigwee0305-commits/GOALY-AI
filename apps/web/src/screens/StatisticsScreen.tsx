import { useEffect, useRef, useState } from 'react';
import type { ApiMode } from '../api/client.js';
import { api } from '../api/index.js';
import { getUserFacingErrorMessage } from '../api/errors.js';
import type { GoalSummary, GoalStatus, PaceStatus, StatsOverviewResponse, StatsRange } from '@goaly/shared';
import { DemoLabel, PageHeading, ProgressBar, SurfaceCard } from '../components/ui.js';
import {
  formatPercent,
  getDailyActivityMaximum,
  getDailyActivityTotal,
  getStatisticsViewState,
  STATISTICS_PERIODS,
} from './statistics-model.js';

function errorMessage(error: unknown) {
  return getUserFacingErrorMessage(error, 'Statistikani yuklab bo‘lmadi. Qayta urinib ko‘ring.');
}

function goalStatusLabel(status: GoalStatus) {
  switch (status) {
    case 'active': return 'Faol';
    case 'paused': return 'To‘xtatilgan';
    case 'completed': return 'Yakunlangan';
    case 'archived': return 'Arxivlangan';
  }
}

function paceLabel(status: PaceStatus) {
  switch (status) {
    case 'ahead': return 'Rejadan oldinda';
    case 'on_track': return 'Reja bo‘yicha';
    case 'behind': return 'Rejadan ortda';
  }
}

function MetricCard({ label, value, note }: { label: string; value: string; note?: string }) {
  return <SurfaceCard><p className="text-sm text-slate-400">{label}</p><p className="mt-3 text-2xl font-semibold tracking-tight text-white">{value}</p>{note && <p className="mt-1 text-xs text-slate-500">{note}</p>}</SurfaceCard>;
}

function DailyTrend({ stats }: { stats: StatsOverviewResponse }) {
  const maximum = getDailyActivityMaximum(stats);
  const total = getDailyActivityTotal(stats);
  return (
    <SurfaceCard>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-base font-semibold text-white">Kunlik faollik</h2><p className="mt-1 text-xs text-slate-400">Qayd turlari kunlar bo‘yicha alohida ko‘rsatilgan</p></div>
        <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-300" aria-label="Grafik izohi">
          <span><i className="mr-1.5 inline-block size-2 rounded-sm bg-emerald-400" />Bajarildi</span>
          <span><i className="mr-1.5 inline-block size-2 rounded-sm bg-amber-400" />Qisman</span>
          <span><i className="mr-1.5 inline-block size-2 rounded-sm bg-slate-500" />O‘tkazildi</span>
        </div>
      </div>
      {total === 0 ? <p className="mt-6 rounded-xl border border-dashed border-slate-700 px-4 py-8 text-center text-sm text-slate-400">Tanlangan davrda progress qaydlari yo‘q.</p> : (
        <div aria-label="Tanlangan davrdagi kunlik check-inlar" className="mt-5 overflow-x-auto pb-2" role="img">
          <div className="flex min-w-max items-end gap-1.5 border-b border-slate-700 px-1">
            {stats.daily_series.map((day) => {
              const count = day.completed_tasks + day.partial_tasks + day.skipped_tasks;
              const height = Math.max(4, Math.round((count / maximum) * 96));
              return <div className="flex w-4 flex-col justify-end" key={day.date} style={{ height: '104px' }} title={`${day.date}: ${day.completed_tasks} bajarildi, ${day.partial_tasks} qisman, ${day.skipped_tasks} o‘tkazildi`}>
                {day.skipped_tasks > 0 && <span className="bg-slate-500" style={{ height: `${(day.skipped_tasks / count) * height}px` }} />}
                {day.partial_tasks > 0 && <span className="bg-amber-400" style={{ height: `${(day.partial_tasks / count) * height}px` }} />}
                {day.completed_tasks > 0 && <span className="bg-emerald-400" style={{ height: `${(day.completed_tasks / count) * height}px` }} />}
              </div>;
            })}
          </div>
          <div className="mt-2 flex justify-between text-[11px] text-slate-500"><span>{stats.daily_series[0]?.date}</span><span>{stats.daily_series.at(-1)?.date}</span></div>
        </div>
      )}
      <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-800 pt-4 text-center">
        <div><p className="text-lg font-semibold text-emerald-300">{stats.daily_series.reduce((sum, day) => sum + day.completed_tasks, 0)}</p><p className="text-[11px] text-slate-500">Bajarildi</p></div>
        <div><p className="text-lg font-semibold text-amber-300">{stats.daily_series.reduce((sum, day) => sum + day.partial_tasks, 0)}</p><p className="text-[11px] text-slate-500">Qisman</p></div>
        <div><p className="text-lg font-semibold text-slate-300">{stats.daily_series.reduce((sum, day) => sum + day.skipped_tasks, 0)}</p><p className="text-[11px] text-slate-500">O‘tkazildi</p></div>
      </div>
    </SurfaceCard>
  );
}

function GoalProgress({ goals }: { goals: GoalSummary[] }) {
  return <SurfaceCard><h2 className="text-base font-semibold text-white">Maqsadlar bo‘yicha progress</h2>{goals.length ? <ul className="mt-4 space-y-4">{goals.map((goal) => <li className="border-t border-slate-800 pt-4 first:border-0 first:pt-0" key={goal.id}><div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-semibold text-slate-100">{goal.title}</h3><p className="mt-1 text-xs text-slate-500">{goalStatusLabel(goal.status)} · {paceLabel(goal.pace_status)}</p></div><span className="text-sm font-semibold text-slate-200">{formatPercent(goal.progress_percent)}</span></div><div className="mt-3"><ProgressBar label={`${goal.title} progressi`} value={goal.progress_percent} /></div></li>)}</ul> : <p className="mt-3 text-sm text-slate-400">Hozircha maqsadlar yo‘q.</p>}</SurfaceCard>;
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
      return () => { mounted.current = false; };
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
      .catch((reason: unknown) => { if (mounted.current && request === requestSequence.current) setError(errorMessage(reason)); })
      .finally(() => { if (mounted.current && request === requestSequence.current) setLoading(false); });
    return () => { mounted.current = false; };
  }, [range, retryCount]);

  const viewState = getStatisticsViewState(loading, error, stats, goals);
  return (
    <>
      <PageHeading eyebrow="Natijalar" title="Statistika" description="Maqsadlaringiz va progress qaydlaringiz bo‘yicha umumiy ko‘rinish." />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        {mode !== 'telegram' && <DemoLabel>Demo rejimi — sintetik statistika</DemoLabel>}
        <div aria-label="Statistika davri" className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-1" role="group">
          {STATISTICS_PERIODS.map((period) => <button aria-pressed={range === period.value} className={`min-h-9 rounded-lg px-3 text-xs font-medium sm:text-sm ${range === period.value ? 'bg-emerald-400 text-slate-950' : 'text-slate-300 hover:bg-slate-800'}`} key={period.value} onClick={() => setRange(period.value)} type="button">{period.label}</button>)}
        </div>
      </div>

      {viewState === 'loading' && <p className="py-12 text-center text-sm text-slate-400" role="status">Statistika yuklanmoqda…</p>}
      {viewState === 'error' && <SurfaceCard className="border-rose-900/70"><div role="alert"><h2 className="font-semibold text-white">Statistikani yuklab bo‘lmadi</h2><p className="mt-2 text-sm text-rose-200">{error}</p><button className="mt-4 min-h-11 rounded-xl border border-slate-700 px-4 text-sm font-semibold text-slate-100 hover:border-emerald-400" onClick={() => setRetryCount((count) => count + 1)} type="button">Qayta urinish</button></div></SurfaceCard>}
      {viewState === 'empty' && <SurfaceCard className="border-dashed py-10 text-center"><h2 className="text-lg font-semibold text-white">Statistika uchun ma’lumot yo‘q</h2><p className="mt-2 text-sm text-slate-400">Maqsad yoki progress qaydlari paydo bo‘lgach natijalar shu yerda ko‘rsatiladi.</p></SurfaceCard>}
      {viewState === 'ready' && stats && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard label="Faol maqsadlar" value={String(stats.active_goals_count)} />
            <MetricCard label="Yakunlangan maqsadlar" value={String(stats.completed_goals_count)} />
            <MetricCard label="Bugungi natija" value={formatPercent(stats.today.completion_rate)} note={`${stats.today.completed} / ${stats.today.total} vazifa`} />
            <MetricCard label="Joriy streak" value={`${stats.streak.current_days} kun`} note={`Eng uzun: ${stats.streak.longest_days} kun`} />
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <MetricCard label="To‘liq bajarilgan kunlar" value={String(stats.streak.done_days)} />
            <MetricCard label="Qisman bajarilgan kunlar" value={String(stats.streak.partial_days)} />
          </div>
          <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.8fr)]">
            <DailyTrend stats={stats} />
            <GoalProgress goals={goals} />
          </div>
          <SurfaceCard className="mt-4"><h2 className="text-base font-semibold text-white">Maqsadlar sur’ati</h2><div className="mt-4 grid grid-cols-3 gap-3 text-center"><div className="rounded-xl bg-slate-950/70 p-3"><p className="text-xl font-semibold text-emerald-300">{stats.goals_pace_breakdown.ahead}</p><p className="mt-1 text-xs text-slate-400">Oldinda</p></div><div className="rounded-xl bg-slate-950/70 p-3"><p className="text-xl font-semibold text-slate-100">{stats.goals_pace_breakdown.on_track}</p><p className="mt-1 text-xs text-slate-400">Reja bo‘yicha</p></div><div className="rounded-xl bg-slate-950/70 p-3"><p className="text-xl font-semibold text-amber-300">{stats.goals_pace_breakdown.behind}</p><p className="mt-1 text-xs text-slate-400">Ortda</p></div></div><p className="mt-3 text-xs text-slate-500">Vaqt mintaqasi: {stats.timezone}</p></SurfaceCard>
        </>
      )}
    </>
  );
}
