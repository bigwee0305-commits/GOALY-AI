import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { createDefaultSessionBootstrap, type SessionBootstrap, type SessionState } from './bootstrap.js';

interface SessionContextValue extends SessionState {
  retry: () => Promise<void>;
  updateProfile: SessionBootstrap['updateProfile'];
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [bootstrap] = useState<SessionBootstrap>(() => createDefaultSessionBootstrap());
  const state = useSyncExternalStore(bootstrap.subscribe, bootstrap.getSnapshot, bootstrap.getSnapshot);

  useEffect(() => {
    void bootstrap.start();
  }, [bootstrap]);

  const value = useMemo<SessionContextValue>(
    () => ({ ...state, retry: bootstrap.retry, updateProfile: bootstrap.updateProfile }),
    [bootstrap, state],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
