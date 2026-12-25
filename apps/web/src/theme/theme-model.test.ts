import { describe, expect, it, vi } from 'vitest';
import { clampProgress } from '../components/ui.js';
import {
  applyThemeToDocument,
  getTelegramCanvasColor,
  isThemePreference,
  readStoredThemePreference,
  readSystemTheme,
  resolveTheme,
  THEME_STORAGE_KEY,
  writeStoredThemePreference,
  type DocumentRootLike,
  type StorageLike,
} from './theme-model.js';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

function createFakeRoot(): { root: DocumentRootLike; props: Map<string, string> } {
  const props = new Map<string, string>();
  const root: DocumentRootLike = {
    dataset: {},
    style: {
      colorScheme: '',
      setProperty(name, value) {
        props.set(name, value);
      },
      removeProperty(name) {
        props.delete(name);
      },
    },
  };
  return { root, props };
}

describe('theme-model — Dark/Light theme resolution, persistence, and Telegram bridge', () => {
  it('validates and persists theme preferences with safe fallback when storage fails', () => {
    expect(isThemePreference('system')).toBe(true);
    expect(isThemePreference('dark')).toBe(true);
    expect(isThemePreference('light')).toBe(true);
    expect(isThemePreference('sepia')).toBe(false);

    const storage = createMemoryStorage();
    expect(readStoredThemePreference(storage)).toBe('system');

    expect(writeStoredThemePreference('light', storage)).toBe(true);
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(readStoredThemePreference(storage)).toBe('light');

    // Corrupt value falls back safely to 'system'
    storage.setItem(THEME_STORAGE_KEY, 'invalid-value');
    expect(readStoredThemePreference(storage)).toBe('system');

    // Blocked storage never throws
    const throwingStorage: StorageLike = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(readStoredThemePreference(throwingStorage)).toBe('system');
    expect(writeStoredThemePreference('dark', throwingStorage)).toBe(false);
  });

  it('resolves theme priority: explicit preference > Telegram colorScheme > OS system > dark fallback', () => {
    expect(resolveTheme({ preference: 'light', systemTheme: 'dark', telegramColorScheme: 'dark' })).toBe('light');
    expect(resolveTheme({ preference: 'dark', systemTheme: 'light', telegramColorScheme: 'light' })).toBe('dark');
    expect(resolveTheme({ preference: 'system', systemTheme: 'dark', telegramColorScheme: 'light' })).toBe('light');
    expect(resolveTheme({ preference: 'system', systemTheme: 'light' })).toBe('light');
    expect(resolveTheme({ preference: 'system', systemTheme: 'dark' })).toBe('dark');

    expect(readSystemTheme(() => ({ matches: true }))).toBe('light');
    expect(readSystemTheme(() => ({ matches: false }))).toBe('dark');
  });

  it('applies theme attributes, Telegram viewport height, and optional chrome colors safely', () => {
    const { root, props } = createFakeRoot();
    const setHeaderColor = vi.fn();
    const setBackgroundColor = vi.fn();

    applyThemeToDocument('light', {
      root,
      telegram: {
        colorScheme: 'light',
        themeParams: { accent_text_color: '#3b82f6' },
        viewport: { height: 700, stableHeight: 684, isExpanded: true, topInset: 88, bottomInset: 16 },
      },
      webApp: { setHeaderColor, setBackgroundColor },
    });

    expect(root.dataset.theme).toBe('light');
    expect(root.style.colorScheme).toBe('light');
    expect(props.get('--goaly-viewport-height')).toBe('684px');
    expect(props.get('--goaly-tg-top-inset')).toBe('88px');
    expect(props.get('--goaly-tg-bottom-inset')).toBe('16px');
    expect(props.get('--goaly-tg-accent-hint')).toBe('#3b82f6');
    expect(setHeaderColor).toHaveBeenCalledWith(getTelegramCanvasColor('light'));
    expect(setBackgroundColor).toHaveBeenCalledWith(getTelegramCanvasColor('light'));

    // Switching back to dark without Telegram SDK cleans optional variables cleanly
    applyThemeToDocument('dark', { root });
    expect(root.dataset.theme).toBe('dark');
    expect(root.style.colorScheme).toBe('dark');
    expect(props.has('--goaly-viewport-height')).toBe(false);
    expect(props.has('--goaly-tg-top-inset')).toBe(false);
    expect(props.has('--goaly-tg-bottom-inset')).toBe(false);
    expect(props.has('--goaly-tg-accent-hint')).toBe(false);
  });

  it('clamps progress bar values safely between 0 and 100', () => {
    expect(clampProgress(-15)).toBe(0);
    expect(clampProgress(42.6)).toBe(43);
    expect(clampProgress(130)).toBe(100);
    expect(clampProgress(Number.NaN)).toBe(0);
  });
});
