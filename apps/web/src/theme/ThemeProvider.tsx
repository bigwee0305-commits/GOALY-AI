import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { getTelegramWebApp } from '../session/telegram-runtime.js';
import {
  applyThemeToDocument,
  readStoredThemePreference,
  readSystemTheme,
  readTelegramThemeSnapshot,
  resolveTheme,
  writeStoredThemePreference,
  type ResolvedTheme,
  type ThemePreference,
} from './theme-model.js';

export interface ThemeContextValue {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setPreference: (next: ThemePreference) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(() =>
    readStoredThemePreference(),
  );
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(() => readSystemTheme());
  const [telegramSnapshot, setTelegramSnapshot] = useState(() =>
    readTelegramThemeSnapshot(getTelegramWebApp()),
  );

  const resolvedTheme = resolveTheme({
    preference,
    systemTheme,
    telegramColorScheme: telegramSnapshot.colorScheme,
  });

  useIsomorphicLayoutEffect(() => {
    applyThemeToDocument(resolvedTheme, {
      telegram: telegramSnapshot,
      webApp: getTelegramWebApp(),
    });
  }, [resolvedTheme, telegramSnapshot]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mediaQuery = window.matchMedia('(prefers-color-scheme: light)');
    const handleMediaChange = () => {
      setSystemTheme(mediaQuery.matches ? 'light' : 'dark');
    };
    mediaQuery.addEventListener('change', handleMediaChange);
    return () => mediaQuery.removeEventListener('change', handleMediaChange);
  }, []);

  useEffect(() => {
    const webApp = getTelegramWebApp();
    if (!webApp || typeof webApp.onEvent !== 'function') return;

    const refreshTelegram = () => {
      setTelegramSnapshot(readTelegramThemeSnapshot(webApp));
    };

    refreshTelegram();
    const lateSync = window.setTimeout(refreshTelegram, 250);

    webApp.onEvent('themeChanged', refreshTelegram);
    webApp.onEvent('viewportChanged', refreshTelegram);
    webApp.onEvent('safeAreaChanged', refreshTelegram);
    webApp.onEvent('contentSafeAreaChanged', refreshTelegram);
    webApp.onEvent('fullscreenChanged', refreshTelegram);
    return () => {
      window.clearTimeout(lateSync);
      webApp.offEvent?.('themeChanged', refreshTelegram);
      webApp.offEvent?.('viewportChanged', refreshTelegram);
      webApp.offEvent?.('safeAreaChanged', refreshTelegram);
      webApp.offEvent?.('contentSafeAreaChanged', refreshTelegram);
      webApp.offEvent?.('fullscreenChanged', refreshTelegram);
    };
  }, []);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    writeStoredThemePreference(next);
  }, []);

  const toggleTheme = useCallback(() => {
    const next: ResolvedTheme = resolvedTheme === 'dark' ? 'light' : 'dark';
    setPreferenceState(next);
    writeStoredThemePreference(next);
  }, [resolvedTheme]);

  const value = useMemo<ThemeContextValue>(
    () => ({ preference, resolvedTheme, setPreference, toggleTheme }),
    [preference, resolvedTheme, setPreference, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return value;
}
