import { DEFAULT_TIMEZONE } from '../constants.js';
import { isValidIanaTimeZone, isValidIsoDate } from '../validation.js';

/**
 * Sof IANA vaqt zonasi va Grigorian lokal sana hisoblagichi (`tgcloud/lib/domain/timezone.js`).
 * Barcha sana arifmetikasi UTC yarim tunda bajariladi — DST siljishlaridan himoyalangan.
 */

const MS_PER_DAY = 86_400_000;

function parseIsoDateUtcMs(isoDate) {
  if (!isValidIsoDate(isoDate)) {
    throw new TypeError(`Noto‘g‘ri YYYY-MM-DD sana: ${String(isoDate)}`);
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function formatUtcMsToIsoDate(utcMs) {
  const dt = new Date(utcMs);
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getIsoWeekday(isoDate) {
  const utcDay = new Date(parseIsoDateUtcMs(isoDate)).getUTCDay();
  return utcDay === 0 ? 7 : utcDay; // 1 = Monday .. 7 = Sunday
}

export function addDays(isoDate, deltaDays) {
  if (typeof deltaDays !== 'number' || !Number.isInteger(deltaDays)) {
    throw new TypeError('deltaDays butun son bo‘lishi kerak');
  }
  return formatUtcMsToIsoDate(parseIsoDateUtcMs(isoDate) + deltaDays * MS_PER_DAY);
}

export function diffDays(startIsoDate, endIsoDate) {
  return Math.round((parseIsoDateUtcMs(endIsoDate) - parseIsoDateUtcMs(startIsoDate)) / MS_PER_DAY);
}

export function getWeekBounds(isoDate) {
  const weekday = getIsoWeekday(isoDate);
  const startDate = addDays(isoDate, -(weekday - 1));
  const endDate = addDays(startDate, 6);
  return { startDate, endDate };
}

export function enumerateDates(startIsoDate, endIsoDate) {
  const span = diffDays(startIsoDate, endIsoDate);
  if (span < 0) return [];
  const dates = [];
  const startMs = parseIsoDateUtcMs(startIsoDate);
  for (let i = 0; i <= span; i += 1) {
    dates.push(formatUtcMsToIsoDate(startMs + i * MS_PER_DAY));
  }
  return dates;
}

export function countScheduledOccurrences(startIsoDate, endIsoDate, weekdays) {
  const span = diffDays(startIsoDate, endIsoDate);
  if (span < 0 || !Array.isArray(weekdays) || weekdays.length === 0) {
    return 0;
  }
  const daySet = new Set(weekdays);
  const fullWeeks = Math.floor((span + 1) / 7);
  const remainder = (span + 1) % 7;
  let count = fullWeeks * daySet.size;
  const startWeekday = getIsoWeekday(startIsoDate);
  for (let offset = 0; offset < remainder; offset += 1) {
    const wd = ((startWeekday - 1 + offset) % 7) + 1;
    if (daySet.has(wd)) count += 1;
  }
  return count;
}

export function getLocalDateParts(date = new Date(), timeZone = DEFAULT_TIMEZONE) {
  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone : DEFAULT_TIMEZONE;
  const safeDate = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(safeDate.getTime())) {
    throw new TypeError('Haqiqiy Date qiymati talab qilinadi');
  }

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

  const parts = {};
  for (const part of formatter.formatToParts(safeDate)) {
    if (part.type !== 'literal') {
      parts[part.type] = part.value;
    }
  }

  const hourNum = Number(parts.hour) % 24;
  const minuteNum = Number(parts.minute);
  const dateStr = `${parts.year}-${parts.month}-${parts.day}`;
  const timeStr = `${String(hourNum).padStart(2, '0')}:${String(minuteNum).padStart(2, '0')}`;

  return {
    date: dateStr,
    time: timeStr,
    hour: hourNum,
    minute: minuteNum,
    weekday: getIsoWeekday(dateStr),
    timezone: safeTz,
  };
}

export function getLocalDate(date = new Date(), timeZone = DEFAULT_TIMEZONE) {
  return getLocalDateParts(date, timeZone).date;
}

export function getLocalTimeHHMM(date = new Date(), timeZone = DEFAULT_TIMEZONE) {
  return getLocalDateParts(date, timeZone).time;
}

function hhmmToMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Foydalanuvchi lokal vaqti `targetHHMM` dan boshlab `[0, windowMinutes)` oralig'ida
 * ekanini tekshiradi (cron 5–15 daqiqalik sikllar uchun).
 */
export function isTimeWithinWindow(currentHHMM, targetHHMM, windowMinutes = 15) {
  const curr = hhmmToMinutes(currentHHMM);
  const target = hhmmToMinutes(targetHHMM);
  const diff = (curr - target + 1440) % 1440;
  return diff >= 0 && diff < windowMinutes;
}
