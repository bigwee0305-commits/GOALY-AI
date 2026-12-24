import { API_VERSION, APP_NAME, type PlanningEngineMode } from '@goaly/shared';

const CURRENT_ENGINE_MODE: PlanningEngineMode = 'rule-based';

export function App() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-8">
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <p className="text-xs font-medium tracking-wider text-emerald-400 uppercase">
          0-bosqich · Monorepo skeleti
        </p>
        <h1 className="mt-2 text-2xl font-semibold text-white">{APP_NAME}</h1>
        <p className="mt-2 text-sm text-slate-400">
          Telegram Mini App frontend tayyor. Keyingi bosqichlarda autentifikatsiya, maqsadlar va
          rejalashtirish modullari ulanadi.
        </p>
        <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-800 pt-4 text-xs">
          <div>
            <dt className="text-slate-500">API versiyasi</dt>
            <dd className="mt-0.5 font-mono text-slate-200">{API_VERSION}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Rejalashtirish rejimi</dt>
            <dd className="mt-0.5 font-mono text-slate-200">{CURRENT_ENGINE_MODE}</dd>
          </div>
        </dl>
      </section>
    </main>
  );
}
