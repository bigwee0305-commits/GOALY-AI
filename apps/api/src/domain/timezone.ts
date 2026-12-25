const WEEKDAY_MAP: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

export interface LocalDateParts {
  date: string;
  time: string;
  weekday: number;
}

export function getLocalDateParts(now: Date, timezone: string): LocalDateParts {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      weekday: 'short',
    }).formatToParts(now);

    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    const rawHour = parts.find((p) => p.type === 'hour')?.value ?? '00';
    const hour = rawHour === '24' ? '00' : rawHour;
    const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
    const weekdayKey = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';

    if (year && month && day) {
      return {
        date: `${year}-${month}-${day}`,
        time: `${hour}:${minute}`,
        weekday: WEEKDAY_MAP[weekdayKey] ?? 1,
      };
    }
  } catch {
    // Fallback to UTC when timezone is unrecognized
  }

  const iso = now.toISOString();
  const utcDay = now.getUTCDay();
  return {
    date: iso.slice(0, 10),
    time: iso.slice(11, 16),
    weekday: utcDay === 0 ? 7 : utcDay,
  };
}

export function getLocalDate(now: Date, timezone: string): string {
  return getLocalDateParts(now, timezone).date;
}

function parseUtcDate(isoDate: string): Date {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(year!, month! - 1, day!));
}

export function addDays(isoDate: string, delta: number): string {
  const dt = parseUtcDate(isoDate);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

export function diffDays(fromIso: string, toIso: string): number {
  const fromMs = parseUtcDate(fromIso).getTime();
  const toMs = parseUtcDate(toIso).getTime();
  return Math.round((toMs - fromMs) / 86_400_000);
}

export function enumerateDates(startIso: string, endIso: string): string[] {
  if (endIso < startIso) return [];
  const total = diffDays(startIso, endIso);
  const dates: string[] = [];
  for (let offset = 0; offset <= total; offset += 1) {
    dates.push(addDays(startIso, offset));
  }
  return dates;
}

export function getIsoWeekday(isoDate: string): number {
  const day = parseUtcDate(isoDate).getUTCDay();
  return day === 0 ? 7 : day;
}

export function countScheduledOccurrences(
  startIso: string,
  endIso: string,
  weekdays: readonly number[],
): number {
  if (endIso < startIso || weekdays.length === 0) return 0;
  const set = new Set(weekdays);
  let count = 0;
  for (const date of enumerateDates(startIso, endIso)) {
    if (set.has(getIsoWeekday(date))) count += 1;
  }
  return count;
}

function toMinutes(hhmm: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function isTimeWithinWindow(
  currentHHMM: string,
  targetHHMM: string,
  windowMinutes = 15,
): boolean {
  const current = toMinutes(currentHHMM);
  const target = toMinutes(targetHHMM);
  if (current === null || target === null) return false;
  const diff = (current - target + 1440) % 1440;
  return diff >= 0 && diff < windowMinutes;
}
