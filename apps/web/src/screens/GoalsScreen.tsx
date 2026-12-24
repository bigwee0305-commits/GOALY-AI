import type { ApiMode } from '../api/client.js';
import { DemoLabel, PageHeading, ProgressBar, SurfaceCard } from '../components/ui.js';

const DEMO_GOALS = [
  { title: 'Har kuni kitob o‘qish', category: 'O‘qish', progress: 62, cadence: 'Haftasiga 5 kun' },
  { title: 'Ingliz tilini rivojlantirish', category: 'Ta’lim', progress: 38, cadence: 'Haftasiga 4 kun' },
  { title: 'Yugurish odatini shakllantirish', category: 'Salomatlik', progress: 74, cadence: 'Haftasiga 3 kun' },
];

export function GoalsScreen({ mode }: { mode: ApiMode }) {
  return (
    <>
      <PageHeading
        eyebrow="Rejalaringiz"
        title="Maqsadlar"
        description="Muhim yo‘nalishlaringizni bir joyda ko‘ring va izchil davom eting."
      />

      {mode === 'mock' ? (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-900/70 bg-amber-950/30 px-4 py-3">
            <p className="text-sm text-amber-100">Bu kartalar faqat interfeys namunasidir. Ular saqlanmaydi.</p>
            <DemoLabel>Demo ma’lumot</DemoLabel>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {DEMO_GOALS.map((goal) => (
              <SurfaceCard key={goal.title}>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <span className="text-xs font-medium text-emerald-300">{goal.category}</span>
                    <h2 className="mt-2 text-base font-semibold text-white">{goal.title}</h2>
                  </div>
                  <span className="shrink-0 text-sm font-semibold text-slate-200">{goal.progress}%</span>
                </div>
                <div className="mt-5">
                  <ProgressBar label={`${goal.title} demo rivojlanishi`} value={goal.progress} />
                </div>
                <p className="mt-3 text-xs text-slate-400">{goal.cadence} <span className="text-slate-600">·</span> demo reja</p>
              </SurfaceCard>
            ))}
          </div>
        </>
      ) : (
        <SurfaceCard className="border-dashed py-10 text-center sm:py-14">
          <span aria-hidden="true" className="mx-auto grid size-12 place-items-center rounded-2xl border border-slate-700 bg-slate-800 text-xl text-emerald-300">◎</span>
          <h2 className="mt-4 text-lg font-semibold text-white">Maqsadlar hali ulanmagan</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-400">
            Haqiqiy maqsadlaringiz bu bo‘limga keyingi bosqichda ulanadi. Demo ma’lumotlar ishlab turgan profilingiz bilan aralashtirilmaydi.
          </p>
        </SurfaceCard>
      )}
    </>
  );
}
