import type { TelegramServerlessSurface } from '../api/telegram-adapter.js';

export interface TelegramWebAppSurface {
  Serverless?: TelegramServerlessSurface;
  ready?: () => void;
  themeParams?: Record<string, unknown>;
  viewportHeight?: unknown;
  viewportStableHeight?: unknown;
  isExpanded?: unknown;
}

export interface TelegramRuntimeSnapshot {
  themeParams: Readonly<Record<string, string>>;
  viewport: {
    height?: number;
    stableHeight?: number;
    isExpanded?: boolean;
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

    return {
      themeParams,
      viewport: {
        ...(height !== undefined ? { height } : {}),
        ...(stableHeight !== undefined ? { stableHeight } : {}),
        ...(isExpanded !== undefined ? { isExpanded } : {}),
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
