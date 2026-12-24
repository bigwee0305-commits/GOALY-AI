import { APP_NAME } from '@goaly/shared';
import { useSession } from './session/SessionProvider.js';

export function App() {
  const session = useSession();

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-8">
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <p className="text-xs font-medium tracking-wider text-emerald-400 uppercase">GOALY AI</p>
        <h1 className="mt-2 text-2xl font-semibold text-white">{APP_NAME}</h1>

        {session.mode === 'mock' && (
          <p className="mt-3 rounded-lg border border-amber-800 bg-amber-950/50 px-3 py-2 text-xs text-amber-200">
            Rivojlantirish rejimi: sinov ma’lumotlari ishlatilmoqda.
          </p>
        )}

        {session.status === 'initializing' && (
          <p className="mt-4 text-sm text-slate-300" role="status">Sessiya yuklanmoqda…</p>
        )}

        {session.status === 'unavailable' && (
          <p className="mt-4 text-sm text-amber-200" role="alert">
            Telegram Mini App muhiti mavjud emas. Ilovani Telegram ichida oching.
          </p>
        )}

        {session.status === 'error' && (
          <div className="mt-4 space-y-3" role="alert">
            <p className="text-sm text-rose-300">
              {session.error?.kind === 'auth'
                ? 'Telegram sessiyasini tasdiqlab bo‘lmadi.'
                : session.error?.message ?? 'Profilni yuklab bo‘lmadi.'}
            </p>
            <button
              className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-slate-950"
              onClick={() => void session.retry()}
              type="button"
            >
              Qayta urinish
            </button>
          </div>
        )}

        {session.status === 'ready' && session.profile && (
          <p className="mt-4 text-sm text-slate-200" role="status">
            Xush kelibsiz, <span className="font-semibold">{session.profile.first_name}</span>.
            Profil muvaffaqiyatli yuklandi.
          </p>
        )}
      </section>
    </main>
  );
}
