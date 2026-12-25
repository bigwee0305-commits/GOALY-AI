import { describe, expect, it } from 'vitest';
import { getAppContentStatus, NAV_ITEMS, navigationReducer } from './app-model.js';

describe('Mini App navigation and session presentation model', () => {
  it('provides the five accessible navigation destinations', () => {
    expect(NAV_ITEMS).toEqual([
      { id: 'home', label: 'Bosh sahifa' },
      { id: 'goals', label: 'Maqsadlar' },
      { id: 'diary', label: 'Kundalik' },
      { id: 'stats', label: 'Statistika' },
      { id: 'profile', label: 'Profil' },
    ]);
  });

  it('changes the active screen without a router', () => {
    expect(navigationReducer('home', 'goals')).toBe('goals');
    expect(navigationReducer('goals', 'diary')).toBe('diary');
    expect(navigationReducer('diary', 'profile')).toBe('profile');
    expect(navigationReducer('goals', 'stats')).toBe('stats');
    expect(navigationReducer('profile', 'home')).toBe('home');
  });

  it('maps every bootstrap state to a clear app content state', () => {
    expect(getAppContentStatus('initializing')).toBe('loading');
    expect(getAppContentStatus('ready')).toBe('ready');
    expect(getAppContentStatus('unavailable')).toBe('unavailable');
    expect(getAppContentStatus('error')).toBe('error');
  });
});
