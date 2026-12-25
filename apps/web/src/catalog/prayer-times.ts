/*
 * Astronomical Prayer Times Calculator for Uzbekistan cities
 * Standard Hanafi Asr (shadow factor = 2), Fajr 18°, Isha 17°
 */

export interface PrayerCity {
  id: string;
  name: string;
  lat: number;
  lng: number;
  utcOffsetHours: number;
}

export const PRAYER_CITIES: readonly PrayerCity[] = [
  { id: 'Toshkent', name: 'Toshkent', lat: 41.2995, lng: 69.2401, utcOffsetHours: 5 },
  { id: 'Samarqand', name: 'Samarqand', lat: 39.6542, lng: 66.9597, utcOffsetHours: 5 },
  { id: 'Buxoro', name: 'Buxoro', lat: 39.7747, lng: 64.4286, utcOffsetHours: 5 },
  { id: 'Andijon', name: 'Andijon', lat: 40.7821, lng: 72.3442, utcOffsetHours: 5 },
  { id: 'Namangan', name: 'Namangan', lat: 40.9983, lng: 71.6726, utcOffsetHours: 5 },
  { id: 'Farg‘ona', name: 'Farg‘ona', lat: 40.3842, lng: 71.7843, utcOffsetHours: 5 },
  { id: 'Qarshi', name: 'Qarshi', lat: 38.8606, lng: 65.7891, utcOffsetHours: 5 },
  { id: 'Termiz', name: 'Termiz', lat: 37.2242, lng: 67.2783, utcOffsetHours: 5 },
  { id: 'Nukus', name: 'Nukus', lat: 42.4619, lng: 59.6166, utcOffsetHours: 5 },
  { id: 'Urganch', name: 'Urganch', lat: 41.55, lng: 60.6333, utcOffsetHours: 5 },
  { id: 'Navoiy', name: 'Navoiy', lat: 40.1039, lng: 65.3688, utcOffsetHours: 5 },
  { id: 'Jizzax', name: 'Jizzax', lat: 40.1158, lng: 67.8422, utcOffsetHours: 5 },
] as const;

export type PrayerKey = 'bomdod' | 'peshin' | 'asr' | 'shom' | 'xufton';

export interface PrayerSlot {
  key: PrayerKey;
  label: string;
  time: string;
  minutesFromMidnight: number;
}

export interface DailyPrayerSchedule {
  city: PrayerCity;
  sunrise: string;
  prayers: PrayerSlot[];
  nextPrayer: PrayerSlot;
  nextIsTomorrow: boolean;
  minutesUntilNext: number;
  countdownLabel: string;
}

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

function dsin(deg: number): number {
  return Math.sin(deg * DEG);
}
function dcos(deg: number): number {
  return Math.cos(deg * DEG);
}
function dtan(deg: number): number {
  return Math.tan(deg * DEG);
}
function darcsin(x: number): number {
  return Math.asin(Math.max(-1, Math.min(1, x))) * RAD;
}
function darccos(x: number): number {
  return Math.acos(Math.max(-1, Math.min(1, x))) * RAD;
}
function darctan2(y: number, x: number): number {
  return Math.atan2(y, x) * RAD;
}
function darccot(x: number): number {
  return Math.atan(1 / x) * RAD;
}

function fixAngle(angle: number): number {
  return ((angle % 360) + 360) % 360;
}

function fixHour(hour: number): number {
  return ((hour % 24) + 24) % 24;
}

function julianDay(year: number, month: number, day: number): number {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const A = Math.floor(y / 100);
  const B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + B - 1524.5;
}

function computeHourAngle(angleDeg: number, lat: number, decl: number): number {
  const numerator = -dsin(angleDeg) - dsin(lat) * dsin(decl);
  const denominator = dcos(lat) * dcos(decl);
  return darccos(numerator / denominator) / 15;
}

function hoursToMinutes(hours: number): number {
  const wrapped = fixHour(hours);
  return Math.round(wrapped * 60) % (24 * 60);
}

function formatMinutes(totalMinutes: number): string {
  const safe = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function resolvePrayerCity(cityName?: string): PrayerCity {
  if (!cityName) return PRAYER_CITIES[0]!;
  const norm = cityName.trim().toLowerCase();
  return (
    PRAYER_CITIES.find(
      (c) => c.id.toLowerCase() === norm || c.name.toLowerCase() === norm,
    ) ?? PRAYER_CITIES[0]!
  );
}

export function formatCountdownUz(minutes: number): string {
  const safe = Math.max(1, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h <= 0) return `${m} daqiqa qoldi`;
  if (m === 0) return `${h} soat qoldi`;
  return `${h} soat ${m} daq qoldi`;
}

export function computeDailyPrayerSchedule(options: {
  cityName?: string;
  now?: Date;
} = {}): DailyPrayerSchedule {
  const city = resolvePrayerCity(options.cityName);
  const now = options.now ?? new Date();

  // Compute local clock in the city's UTC offset
  const localMs = now.getTime() + city.utcOffsetHours * 3_600_000;
  const local = new Date(localMs);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth() + 1;
  const day = local.getUTCDate();
  const currentMinutes = local.getUTCHours() * 60 + local.getUTCMinutes();

  const jd = julianDay(year, month, day) - city.lng / (15 * 24);
  const d = jd - 2451545.0;

  const g = fixAngle(357.529 + 0.98560028 * d);
  const q = fixAngle(280.459 + 0.98564736 * d);
  const L = fixAngle(q + 1.915 * dsin(g) + 0.02 * dsin(2 * g));
  const e = 23.439 - 0.00000036 * d;

  const ra = darctan2(dcos(e) * dsin(L), dcos(L)) / 15;
  const eqt = q / 15 - fixHour(ra);
  const decl = darcsin(dsin(e) * dsin(L));

  const midDay = fixHour(12 - eqt) + city.utcOffsetHours - city.lng / 15;

  const fajrH = midDay - computeHourAngle(18, city.lat, decl);
  const sunriseH = midDay - computeHourAngle(0.833, city.lat, decl);
  const dhuhrH = midDay + 2 / 60;
  // Hanafi Asr (shadow factor = 2)
  const asrAlt = darccot(2 + dtan(Math.abs(city.lat - decl)));
  const asrH = midDay + computeHourAngle(-asrAlt, city.lat, decl);
  const maghribH = midDay + computeHourAngle(0.833, city.lat, decl) + 2 / 60;
  const ishaH = midDay + computeHourAngle(17, city.lat, decl);

  const bomdodMin = hoursToMinutes(fajrH);
  const peshinMin = hoursToMinutes(dhuhrH);
  const asrMin = hoursToMinutes(asrH);
  const shomMin = hoursToMinutes(maghribH);
  const xuftonMin = hoursToMinutes(ishaH);

  const prayers: PrayerSlot[] = [
    { key: 'bomdod', label: 'Bomdod', time: formatMinutes(bomdodMin), minutesFromMidnight: bomdodMin },
    { key: 'peshin', label: 'Peshin', time: formatMinutes(peshinMin), minutesFromMidnight: peshinMin },
    { key: 'asr', label: 'Asr', time: formatMinutes(asrMin), minutesFromMidnight: asrMin },
    { key: 'shom', label: 'Shom', time: formatMinutes(shomMin), minutesFromMidnight: shomMin },
    { key: 'xufton', label: 'Xufton', time: formatMinutes(xuftonMin), minutesFromMidnight: xuftonMin },
  ];

  const upcoming = prayers.find((slot) => slot.minutesFromMidnight > currentMinutes);
  const nextPrayer = upcoming ?? prayers[0]!;
  const nextIsTomorrow = !upcoming;
  const minutesUntilNext = nextIsTomorrow
    ? 1440 - currentMinutes + nextPrayer.minutesFromMidnight
    : nextPrayer.minutesFromMidnight - currentMinutes;

  return {
    city,
    sunrise: formatMinutes(hoursToMinutes(sunriseH)),
    prayers,
    nextPrayer,
    nextIsTomorrow,
    minutesUntilNext,
    countdownLabel: formatCountdownUz(minutesUntilNext),
  };
}
