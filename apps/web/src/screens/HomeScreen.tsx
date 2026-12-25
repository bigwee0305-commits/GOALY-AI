import type { ApiMode } from '../api/client.js';
import { DemoLabel, PageHeading, SurfaceCard } from '../components/ui.js';
import type { AppScreen } from '../app-model.js';

interface HomeScreenProps {
  firstName: string;
  mode: ApiMode;
  onNavigate: (screen: AppScreen) => void;
}

const DEMO_SUMMARIES = [
  { label: 'Faol maqsadlar', value: '3', note: 'namuna' },
  { label: 'Haftalik faollik', value: '4 kun', note: 'namuna' },
  { label: 'Umumiy rivojlanish', value: '68%', note: 'namuna' },
];

export function HomeScreen({ firstName, mode, onNavigate }: HomeScreenProps) {
  const isDemo = mode !== 'telegram';

  return (
    <>
      <PageHeading
        eyebrow="Bosh sahifa"
        title={`Salom, ${firstName}`}
        description="Bugungi qadamlaringizni rejalashtiring va maqsadlaringiz sari izchil harakat qiling."
      />

      {isDemo ? (
        <section aria-label="Demo ko‘rsatkichlar" className="mb-7">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-200">Umumiy ko‘rinish</h2>
            <DemoLabel>Faqat namuna</DemoLabel>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {DEMO_SUMMARIES.map((summary) => (
              <SurfaceCard className="min-h-32" key={summary.label}>
                <p className="text-sm text-slate-400">{summary.label}</p>
                <p className="mt-4 text-2xl font-semibold tracking-tight text-white">{summary.value}</p>
                <p className="mt-1 text-xs text-slate-500">Demo ko‘rsatkich</p>
              </SurfaceCard>
            ))}
          </div>
        </section>
      ) : (
        <SurfaceCard className="mb-7 border-dashed">
          <p className="text-sm font-medium text-slate-200">Ko‘rsatkichlar hozircha ulanmagan</p>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            Bu yerda haqiqiy natijalar ko‘rsatiladi. Hozircha demo raqamlar ishlatilmaydi.
          </p>
        </SurfaceCard>
      )}

      <SurfaceCard className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">Keyingi qadam</p>
          <h2 className="mt-2 text-lg font-semibold text-white">Maqsadlaringizni ko‘rib chiqing</h2>
          <p className="mt-1 max-w-xl text-sm leading-6 text-slate-400">
            {isDemo
              ? 'Namuna maqsadlar bilan interfeysni tanishib chiqing.'
              : 'Maqsadlar bo‘limi keyingi bosqichda haqiqiy ma’lumotlar bilan ulanadi.'}
          </p>
        </div>
        <button
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-emerald-400 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
          onClick={() => onNavigate('goals')}
          type="button"
        >
          Maqsadlarga o‘tish
        </button>
      </SurfaceCard>
    </>
  );
}
