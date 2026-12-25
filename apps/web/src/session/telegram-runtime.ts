import type { TelegramServerlessSurface } from '../api/telegram-adapter.js';

export interface TelegramBackButtonSurface {
  isVisible?: boolean;
  show?: () => void;
  hide?: () => void;
  onClick?: (callback: () => void) => void;
  offClick?: (callback: () => void) => void;
}

export interface TelegramHapticFeedbackSurface {
  impactOccurred?: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
  notificationOccurred?: (type: 'error' | 'success' | 'warning') => void;
  selectionChanged?: () => void;
}

export interface TelegramSafeAreaInset {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}

export interface TelegramWebAppSurface {
  Serverless?: TelegramServerlessSurface;
  initData?: string;
  ready?: () => void;
  expand?: () => void;
  colorScheme?: unknown;
  themeParams?: Record<string, unknown>;
  viewportHeight?: unknown;
  viewportStableHeight?: unknown;
  isExpanded?: unknown;
  isFullscreen?: unknown;
  safeAreaInset?: TelegramSafeAreaInset;
  contentSafeAreaInset?: TelegramSafeAreaInset;
  onEvent?: (eventType: string, handler: () => void) => void;
  offEvent?: (eventType: string, handler: () => void) => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  BackButton?: TelegramBackButtonSurface;
  HapticFeedback?: TelegramHapticFeedbackSurface;
}

export interface TelegramRuntimeSnapshot {
  colorScheme?: 'light' | 'dark';
  themeParams: Readonly<Record<string, string>>;
  viewport: {
    height?: number;
    stableHeight?: number;
    isExpanded?: boolean;
    isFullscreen?: boolean;
    topInset?: number;
    bottomInset?: number;
  };
}

export function getTelegramWebApp(): TelegramWebAppSurface | undefined {
  try {
    if (typeof window === 'undefined') return undefined;
    return (window as Window & { Telegram?: { WebApp?: TelegramWebAppSurface } }).Telegram?.WebApp;
  } catch {
    return undefined;
  }
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function readTelegramRuntimeSnapshot(
  webApp: TelegramWebAppSurface | undefined,
): TelegramRuntimeSnapshot {
  try {
    const rawTheme = webApp?.themeParams;
    const themeParams: Record<string, string> = {};
    if (rawTheme && typeof rawTheme === 'object') {
      for (const [key, value] of Object.entries(rawTheme)) {
        if (typeof value === 'string') themeParams[key] = value;
      }
    }

    const height = finiteNumber(webApp?.viewportHeight);
    const stableHeight = finiteNumber(webApp?.viewportStableHeight);
    const isExpanded = typeof webApp?.isExpanded === 'boolean' ? webApp.isExpanded : undefined;
    const isFullscreen = typeof webApp?.isFullscreen === 'boolean' ? webApp.isFullscreen : undefined;

    const safeTop = finiteNumber(webApp?.safeAreaInset?.top) ?? 0;
    const contentTop = finiteNumber(webApp?.contentSafeAreaInset?.top) ?? 0;
    const rawTopInset = safeTop + contentTop;
    const topInset =
      rawTopInset > 0
        ? Math.round(rawTopInset)
        : isFullscreen
          ? 88
          : undefined;

    const safeBottom = finiteNumber(webApp?.safeAreaInset?.bottom) ?? 0;
    const contentBottom = finiteNumber(webApp?.contentSafeAreaInset?.bottom) ?? 0;
    const rawBottomInset = safeBottom + contentBottom;
    const bottomInset = rawBottomInset > 0 ? Math.round(rawBottomInset) : undefined;

    const colorScheme =
      webApp?.colorScheme === 'light' || webApp?.colorScheme === 'dark'
        ? webApp.colorScheme
        : undefined;

    return {
      ...(colorScheme !== undefined ? { colorScheme } : {}),
      themeParams,
      viewport: {
        ...(height !== undefined ? { height } : {}),
        ...(stableHeight !== undefined ? { stableHeight } : {}),
        ...(isExpanded !== undefined ? { isExpanded } : {}),
        ...(isFullscreen !== undefined ? { isFullscreen } : {}),
        ...(topInset !== undefined ? { topInset } : {}),
        ...(bottomInset !== undefined ? { bottomInset } : {}),
      },
    };
  } catch {
    return { themeParams: {}, viewport: {} };
  }
}

export function isTelegramServerlessAvailable(
  webApp: TelegramWebAppSurface | undefined,
): boolean {
  return typeof webApp?.Serverless?.call === 'function';
}

export function isTelegramInitDataAvailable(
  webApp: TelegramWebAppSurface | undefined,
): boolean {
  return typeof webApp?.initData === 'string' && webApp.initData.trim().length > 0;
}

export function hapticSelection(): void {
  try {
    getTelegramWebApp()?.HapticFeedback?.selectionChanged?.();
  } catch {
    // Graceful no-op outside Telegram
  }
}

export function hapticImpact(style: 'light' | 'medium' | 'heavy' = 'light'): void {
  try {
    getTelegramWebApp()?.HapticFeedback?.impactOccurred?.(style);
  } catch {
    // Graceful no-op outside Telegram
  }
}

export function hapticNotification(type: 'success' | 'warning' | 'error'): void {
  try {
    getTelegramWebApp()?.HapticFeedback?.notificationOccurred?.(type);
  } catch {
    // Graceful no-op outside Telegram
  }
}
