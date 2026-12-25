import {
  readTelegramRuntimeSnapshot,
  type TelegramRuntimeSnapshot,
  type TelegramWebAppSurface,
} from '../session/telegram-runtime.js';

export type ThemePreference = 'system' | 'dark' | 'light';
export type ResolvedTheme = 'dark' | 'light';

export const THEME_STORAGE_KEY = 'goaly:theme';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface DocumentRootLike {
  dataset: Record<string, string | undefined>;
  style: {
    colorScheme: string;
    setProperty(name: string, value: string): void;
    removeProperty(name: string): void;
  };
}

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'dark' || value === 'light';
}

export function readStoredThemePreference(storage?: StorageLike | null): ThemePreference {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!target) return 'system';
    const raw = target.getItem(THEME_STORAGE_KEY);
    return isThemePreference(raw) ? raw : 'system';
  } catch {
    return 'system';
  }
}

export function writeStoredThemePreference(
  preference: ThemePreference,
  storage?: StorageLike | null,
): boolean {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!target) return false;
    target.setItem(THEME_STORAGE_KEY, preference);
    return true;
  } catch {
    return false;
  }
}

export function readSystemTheme(
  matchMediaFn?: (query: string) => { matches: boolean },
): ResolvedTheme {
  try {
    const matcher =
      matchMediaFn ??
      (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia.bind(window)
        : undefined);
    if (!matcher) return 'dark';
    return matcher('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export interface ResolveThemeInput {
  preference: ThemePreference;
  systemTheme: ResolvedTheme;
  telegramColorScheme?: ResolvedTheme;
}

/**
 * Resolves the active UI theme:
 * 1. Explicit user preference ('dark' | 'light') always wins.
 * 2. When 'system', Telegram WebApp colorScheme (if present) takes precedence over OS media query.
 * 3. Falls back to system preference (or 'dark').
 */
export function resolveTheme({
  preference,
  systemTheme,
  telegramColorScheme,
}: ResolveThemeInput): ResolvedTheme {
  if (preference === 'dark' || preference === 'light') {
    return preference;
  }
  return telegramColorScheme ?? systemTheme;
}

export function getTelegramCanvasColor(resolvedTheme: ResolvedTheme): string {
  return resolvedTheme === 'light' ? '#e4f1fd' : '#12152e';
}

export function applyThemeToDocument(
  resolvedTheme: ResolvedTheme,
  options: {
    root?: DocumentRootLike | null;
    telegram?: TelegramRuntimeSnapshot;
    webApp?: TelegramWebAppSurface;
  } = {},
): void {
  const root =
    options.root !== undefined
      ? options.root
      : typeof document !== 'undefined'
        ? document.documentElement
        : null;

  if (root) {
    root.dataset.theme = resolvedTheme;
    root.style.colorScheme = resolvedTheme;

    const stableHeight = options.telegram?.viewport.stableHeight;
    const height = options.telegram?.viewport.height;
    const viewportPx = stableHeight ?? height;
    if (viewportPx !== undefined && viewportPx > 0) {
      root.style.setProperty('--goaly-viewport-height', `${Math.round(viewportPx)}px`);
    } else {
      root.style.removeProperty('--goaly-viewport-height');
    }

    const topInset = options.telegram?.viewport.topInset;
    if (topInset !== undefined && topInset > 0) {
      root.style.setProperty('--goaly-tg-top-inset', `${Math.round(topInset)}px`);
    } else {
      root.style.removeProperty('--goaly-tg-top-inset');
    }

    const bottomInset = options.telegram?.viewport.bottomInset;
    if (bottomInset !== undefined && bottomInset > 0) {
      root.style.setProperty('--goaly-tg-bottom-inset', `${Math.round(bottomInset)}px`);
    } else {
      root.style.removeProperty('--goaly-tg-bottom-inset');
    }

    // Expose available Telegram themeParams as optional reference variables
    // without overriding GOALY AI's accessible contrast tokens.
    const tgAccent = options.telegram?.themeParams.accent_text_color;
    if (tgAccent) {
      root.style.setProperty('--goaly-tg-accent-hint', tgAccent);
    } else {
      root.style.removeProperty('--goaly-tg-accent-hint');
    }
  }

  // Optional Telegram WebApp chrome sync — strictly feature-detected, never mandatory
  try {
    const bgColor = getTelegramCanvasColor(resolvedTheme);
    options.webApp?.setHeaderColor?.(bgColor);
    options.webApp?.setBackgroundColor?.(bgColor);
  } catch {
    // Ignore unsupported Telegram client versions
  }
}

export function readTelegramThemeSnapshot(
  webApp: TelegramWebAppSurface | undefined,
): TelegramRuntimeSnapshot {
  return readTelegramRuntimeSnapshot(webApp);
}
