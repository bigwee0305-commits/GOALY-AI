import type { SessionStatus } from './session/bootstrap.js';

export type AppScreen = 'home' | 'goals' | 'tasks' | 'stats' | 'profile';
export type AppContentStatus = 'loading' | 'ready' | 'unavailable' | 'error';

export const NAV_ITEMS: ReadonlyArray<{ id: AppScreen; label: string }> = [
  { id: 'home', label: 'Bosh sahifa' },
  { id: 'goals', label: 'Maqsadlar' },
  { id: 'tasks', label: 'Vazifalar' },
  { id: 'stats', label: 'Statistika' },
  { id: 'profile', label: 'Profil' },
];

export function navigationReducer(_current: AppScreen, next: AppScreen): AppScreen {
  return next;
}

export function getAppContentStatus(status: SessionStatus): AppContentStatus {
  switch (status) {
    case 'initializing':
      return 'loading';
    case 'ready':
      return 'ready';
    case 'unavailable':
      return 'unavailable';
    case 'error':
      return 'error';
  }
}
