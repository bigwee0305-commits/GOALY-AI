import { describe, expect, it } from 'vitest';
import {
  addDays,
  countScheduledOccurrences,
  diffDays,
  enumerateDates,
  getIsoWeekday,
  getLocalDate,
  getLocalDateParts,
  getLocalTimeHHMM,
  getWeekBounds,
  isTimeWithinWindow,
} from '../../tgcloud/lib/domain/timezone.js';

describe('tgcloud/lib/domain/timezone.js', () => {
  it('computes IANA local date/time accurately across UTC vs Asia/Tashkent and America/New_York', () => {
    // 2026-12-24 20:30 UTC -> 2026-12-25 01:30 Asia/Tashkent (+5) -> 2026-12-24 15:30 America/New_York (-5)
    const instant = new Date('2026-12-24T20:30:00.000Z');

    expect(getLocalDate(instant, 'UTC')).toBe('2026-12-24');
    expect(getLocalTimeHHMM(instant, 'UTC')).toBe('20:30');

    const tashkent = getLocalDateParts(instant, 'Asia/Tashkent');
    expect(tashkent).toEqual({
      date: '2026-12-25',
      time: '01:30',
      hour: 1,
      minute: 30,
      weekday: 5, // Friday
      timezone: 'Asia/Tashkent',
    });

    const ny = getLocalDateParts(instant, 'America/New_York');
    expect(ny.date).toBe('2026-12-24');
    expect(ny.time).toBe('15:30');
    expect(ny.weekday).toBe(4); // Thursday
  });

  it('handles leap years, ISO weekdays, week bounds, date arithmetic, and scheduled occurrences', () => {
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2024-02-29', 1)).toBe('2024-03-01');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(diffDays('2026-12-24', '2026-12-31')).toBe(7);

    expect(getIsoWeekday('2026-12-21')).toBe(1); // Mon
    expect(getIsoWeekday('2026-12-27')).toBe(7); // Sun
    expect(getWeekBounds('2026-12-24')).toEqual({
      startDate: '2026-12-21',
      endDate: '2026-12-27',
    });
    expect(enumerateDates('2026-12-24', '2026-12-26')).toEqual([
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
    ]);
    // Mon Dec 21 .. Sun Dec 27 has Mon(1), Wed(3), Fri(5) = 3 occurrences
    expect(countScheduledOccurrences('2026-12-21', '2026-12-27', [1, 3, 5])).toBe(3);
  });

  it('checks reminder time windows including midnight wrap-around', () => {
    expect(isTimeWithinWindow('09:00', '09:00', 15)).toBe(true);
    expect(isTimeWithinWindow('09:14', '09:00', 15)).toBe(true);
    expect(isTimeWithinWindow('09:15', '09:00', 15)).toBe(false);
    expect(isTimeWithinWindow('08:59', '09:00', 15)).toBe(false);
    expect(isTimeWithinWindow('00:05', '23:55', 15)).toBe(true);
  });
});
