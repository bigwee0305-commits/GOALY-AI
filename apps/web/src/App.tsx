import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { APP_NAME } from '@goaly/shared';
import { api } from './api/index.js';
import { isDemoMode, type ApiMode } from './api/client.js';
import { getAppContentStatus, navigationReducer, type AppScreen } from './app-model.js';
import { AppShell } from './components/AppShell.js';
import { OnboardingScreen } from './components/OnboardingScreen.js';
import { ThemeToggle } from './components/ThemeToggle.js';
import { ToastProvider, useTelegramBackButton, useToast } from './components/Toast.js';
import { Badge, Button, SurfaceCard } from './components/ui.js';
import { DiaryScreen } from './screens/DiaryScreen.js';
import { GoalsScreen, type GoalsInitialIntent } from './screens/GoalsScreen.js';
import { HomeScreen } from './screens/HomeScreen.js';
import { ProfileScreen } from './screens/ProfileScreen.js';
import { StatisticsScreen } from './screens/StatisticsScreen.js';
import { useSession } from './session/SessionProvider.js';
import { hapticSelection } from './session/telegram-runtime.js';

function SessionStatusPanel({
  status,
  mode,
  message,
  retry,
}: {
  status: 'loading' | 'unavailable' | 'error';
  mode: ApiMode;
  message?: string;
  retry: () => Promise<void>;
}) {
  const title = {
    loading: 'Sessiya yuklanmoqda',
    unavailable: 'Telegram muhiti topilmadi',
    error: 'Profilni yuklab bo‘lmadi',
  }[status];

  return (
    <main className="grid min-h-[var(--goaly-viewport-height)] place-items-center px-4 py-10 text-[var(--goaly-text-primary)]">
      <SurfaceCard className="w-full max-w-lg" variant="elevated">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="goaly-brand-emblem grid size-10 place-items-center rounded-xl font-bold"
            >
              G
            </span>
            <div>
              <p className="text-xs font-semibold tracking-wider text-[var(--goaly-accent-text)] uppercase">
                GOALY AI
              </p>
              <h1 className="mt-1 text-xl font-semibold text-[var(--goaly-text-primary)]">
                {APP_NAME}
              </h1>
            </div>
          </div>
          <ThemeToggle />
        </div>

        {isDemoMode(mode) && (
          <div className="mt-4">
            <Badge tone="warning">
              Demo ma’lumotlar: sintetik namuna, Telegram akkauntingizga ulanmagan.
            </Badge>
          </div>
        )}

        <div className="mt-5" role={status === 'loading' ? 'status' : 'alert'}>
          <h2 className="text-base font-semibold text-[var(--goaly-text-primary)]">{title}</h2>
          <p className="mt-2 text-sm leading-6 text-[var(--goaly-text-muted)]">
            {status === 'loading' && 'Profil ma’lumotlari tekshirilmoqda.'}
            {status === 'unavailable' &&
              'Ilovani Telegram ichida oching yoki mahalliy sinov uchun demo rejimidan foydalaning.'}
            {status === 'error' && (message ?? 'Birozdan so‘ng qayta urinib ko‘ring.')}
          </p>
        </div>

        {status !== 'loading' && (
          <Button className="mt-5" onClick={() => void retry()} variant="secondary">
            Qayta urinish
          </Button>
        )}
      </SurfaceCard>
    </main>
  );
}

function AppWorkspace() {
  const session = useSession();
  const { showToast } = useToast();
  const [screen, navigate] = useReducer(navigationReducer, 'home');
  const [streakDays, setStreakDays] = useState<number | null>(null);
  const [goalsIntent, setGoalsIntent] = useState<GoalsInitialIntent | null>(null);
  const [subOverlayActive, setSubOverlayActive] = useState(false);
  const startParamHandled = useRef(false);
  const contentStatus = getAppContentStatus(session.status);

  // Auto-handle Telegram Mini App start_param deep links (`ref_CODE` or `chal_CODE`)
  useEffect(() => {
    if (contentStatus !== 'ready' || !session.profile || startParamHandled.current) return;
    startParamHandled.current = true;
    const rawParam = (
      window as Window & {
        Telegram?: { WebApp?: { initDataUnsafe?: { start_param?: unknown } } };
      }
    ).Telegram?.WebApp?.initDataUnsafe?.start_param;
    const param = typeof rawParam === 'string' ? rawParam.trim() : '';
    if (!param) return;

    if (param.toLowerCase().startsWith('ref_')) {
      const code = param.slice(4).trim().toUpperCase();
      if (code.length >= 4) {
        void api
          .claimReferral(code)
          .then((res) => {
            if (res.claimed) showToast(res.message, 'success');
          })
          .catch(() => {
            // Silently ignore invalid/already-used deep links
          });
      }
    } else if (param.toLowerCase().startsWith('chal_')) {
      const code = param.slice(5).trim().toUpperCase();
      if (code.length >= 4) {
        void api
          .joinChallenge(code)
          .then((res) => {
            showToast(`🤝 «${res.challenge.title}» challenge’iga qo‘shildingiz!`, 'success');
            setGoalsIntent({ kind: 'challenges' });
            navigate('goals');
          })
          .catch(() => {
            // Ignore invalid code
          });
      }
    }
  }, [contentStatus, session.profile, showToast]);

  const handleNavigate = useCallback((next: AppScreen) => {
    setGoalsIntent(null);
    setSubOverlayActive(false);
    navigate(next);
  }, []);

  const handleOpenCreateGoal = useCallback(() => {
    hapticSelection();
    setGoalsIntent({ kind: 'create' });
    navigate('goals');
  }, []);

  const handleOpenAiGoal = useCallback(() => {
    hapticSelection();
    setGoalsIntent({ kind: 'ai-create' });
    navigate('goals');
  }, []);

  const handleOpenGoalDetail = useCallback((goalId: string) => {
    hapticSelection();
    setGoalsIntent({ kind: 'detail', goalId });
    navigate('goals');
  }, []);

  useTelegramBackButton(screen !== 'home' && !subOverlayActive, () => {
    hapticSelection();
    handleNavigate('home');
  });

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

  if (session.profile.onboarding_completed === false) {
    return (
      <OnboardingScreen
        onComplete={session.updateProfile}
        profile={session.profile}
      />
    );
  }

  const displayName =
    session.profile.full_name?.trim().split(/\s+/)[0] || session.profile.first_name;

  const content = {
    home: (
      <HomeScreen
        firstName={displayName}
        mode={session.mode}
        onCreateGoal={handleOpenCreateGoal}
        onNavigate={handleNavigate}
        onOpenAiGoal={handleOpenAiGoal}
        onOpenGoal={handleOpenGoalDetail}
        onStreakLoaded={setStreakDays}
        timezone={session.profile.timezone}
      />
    ),
    goals: (
      <GoalsScreen
        initialIntent={goalsIntent}
        mode={session.mode}
        onIntentConsumed={() => setGoalsIntent(null)}
        onOverlayChange={setSubOverlayActive}
        timezone={session.profile.timezone}
      />
    ),
    diary: (
      <DiaryScreen
        mode={session.mode}
        onNavigate={handleNavigate}
        onProfileUpdated={session.updateProfile}
        profile={session.profile}
      />
    ),
    stats: (
      <StatisticsScreen
        displayName={displayName}
        mode={session.mode}
      />
    ),
    profile: (
      <ProfileScreen
        mode={session.mode}
        onProfileUpdated={session.updateProfile}
        profile={session.profile}
      />
    ),
  }[screen];

  return (
    <AppShell
      firstName={displayName}
      mode={session.mode}
      onNavigate={handleNavigate}
      reminderEnabled={session.profile.reminder_enabled}
      screen={screen}
      streakDays={streakDays}
    >
      {content}
    </AppShell>
  );
}

export function App() {
  return (
    <ToastProvider>
      <AppWorkspace />
    </ToastProvider>
  );
}
