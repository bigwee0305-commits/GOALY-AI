import { useReducer } from 'react';
import { APP_NAME } from '@goaly/shared';
import { getAppContentStatus, navigationReducer } from './app-model.js';
import { AppShell } from './components/AppShell.js';
import { SurfaceCard } from './components/ui.js';
import { GoalsScreen } from './screens/GoalsScreen.js';
import { HomeScreen } from './screens/HomeScreen.js';
import { ProfileScreen } from './screens/ProfileScreen.js';
import { TasksScreen } from './screens/TasksScreen.js';
import { StatisticsScreen } from './screens/StatisticsScreen.js';
import { useSession } from './session/SessionProvider.js';

function SessionStatusPanel({
  status,
  mode,
  message,
  retry,
}: {
  status: 'loading' | 'unavailable' | 'error';
  mode: 'mock' | 'demo' | 'telegram';
  message?: string;
  retry: () => Promise<void>;
}) {
  const title = {
    loading: 'Sessiya yuklanmoqda',
    unavailable: 'Telegram muhiti topilmadi',
    error: 'Profilni yuklab bo‘lmadi',
  }[status];

  return (
    <main className="grid min-h-dvh place-items-center bg-slate-950 px-4 py-10 text-slate-100">
      <SurfaceCard className="w-full max-w-lg">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="grid size-10 place-items-center rounded-xl bg-emerald-400 font-bold text-slate-950">G</span>
          <div>
            <p className="text-xs font-medium tracking-wider text-emerald-300 uppercase">GOALY AI</p>
            <h1 className="mt-1 text-xl font-semibold text-white">{APP_NAME}</h1>
          </div>
        </div>
        {mode !== 'telegram' && <p className="mt-4 text-xs text-amber-200">Demo ma’lumotlar: sintetik namuna, Telegram akkauntingizga ulanmagan.</p>}
        <div className="mt-5" role={status === 'loading' ? 'status' : 'alert'}>
          <h2 className="text-base font-semibold text-slate-100">{title}</h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            {status === 'loading' && 'Profil ma’lumotlari tekshirilmoqda.'}
            {status === 'unavailable' && 'Ilovani Telegram ichida oching yoki mahalliy sinov uchun demo rejimidan foydalaning.'}
            {status === 'error' && (message ?? 'Birozdan so‘ng qayta urinib ko‘ring.')}
          </p>
        </div>
        {status !== 'loading' && (
          <button
            className="mt-5 min-h-11 rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-100 hover:border-emerald-400 hover:text-emerald-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
            onClick={() => void retry()}
            type="button"
          >
            Qayta urinish
          </button>
        )}
      </SurfaceCard>
    </main>
  );
}

export function App() {
  const session = useSession();
  const [screen, navigate] = useReducer(navigationReducer, 'home');
  const contentStatus = getAppContentStatus(session.status);

  if (contentStatus !== 'ready' || !session.profile) {
    const status = contentStatus === 'ready' ? 'error' : contentStatus;
    return (
      <SessionStatusPanel
        message={session.error?.message}
        mode={session.mode}
        retry={session.retry}
        status={status}
      />
    );
  }

  const content = {
    home: <HomeScreen firstName={session.profile.first_name} mode={session.mode} onNavigate={navigate} />,
    goals: <GoalsScreen mode={session.mode} />,
    tasks: <TasksScreen mode={session.mode} />,
    stats: <StatisticsScreen mode={session.mode} />,
    profile: <ProfileScreen mode={session.mode} onProfileUpdated={session.updateProfile} profile={session.profile} />,
  }[screen];

  return (
    <AppShell
      firstName={session.profile.first_name}
      mode={session.mode}
      onNavigate={navigate}
      screen={screen}
    >
      {content}
    </AppShell>
  );
}
