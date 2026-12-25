import { describe, expect, it } from 'vitest';
import {
  buildDateStrip,
  countWords,
  formatDiaryFullDate,
  formatDiaryOwnerTitle,
  resolveDiaryTheme,
  shiftIsoDate,
} from './diary-model.js';

describe('diary-model', () => {
  it('selects distinct gender-tailored themes for female, male, and neutral profiles', () => {
    const female = resolveDiaryTheme('female');
    const male = resolveDiaryTheme('male');
    const neutral = resolveDiaryTheme(null);

    expect(female.variant).toBe('female');
    expect(male.variant).toBe('male');
    expect(neutral.variant).toBe('neutral');
    expect(female.editionBadge).not.toBe(male.editionBadge);
    expect(female.prompts[0]).not.toBe(male.prompts[0]);
  });

  it('shifts ISO calendar dates accurately across month boundaries', () => {
    expect(shiftIsoDate('2026-12-25', -1)).toBe('2026-12-24');
    expect(shiftIsoDate('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftIsoDate('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('formats Uzbek diary dates and builds a 7-day strip capped at today', () => {
    const formatted = formatDiaryFullDate('2026-12-25');
    expect(formatted.dayNumber).toBe('25');
    expect(formatted.monthYear).toBe('dekabr, 2026');
    expect(formatted.weekday).toBe('Juma');

    const strip = buildDateStrip('2026-12-25', '2026-12-25');
    expect(strip).toHaveLength(7);
    expect(strip[6]?.isoDate).toBe('2026-12-25');
    expect(strip[6]?.isToday).toBe(true);
    expect(strip.every((item) => item.isoDate <= '2026-12-25')).toBe(true);
  });

  it('counts words and formats owner notebook title cleanly', () => {
    expect(countWords('')).toBe(0);
    expect(countWords('Bugun juda ajoyib kun bo‘ldi')).toBe(5);
    expect(formatDiaryOwnerTitle('Madina Karimova')).toBe('Madinaning kundaligi');
    expect(formatDiaryOwnerTitle('')).toBe('Shaxsiy kundaligim');
  });
});
