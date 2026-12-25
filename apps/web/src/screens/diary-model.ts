import type { DiaryEntry, DiaryMood, DiaryPaperStyle, UserGender } from '@goaly/shared';

export type DiaryThemeVariant = 'female' | 'male' | 'neutral';
export type DiaryFontSize = 'sm' | 'md' | 'lg';

export interface DiaryMoodOption {
  id: DiaryMood;
  emoji: string;
  label: string;
  dotColor: string;
}

export interface DiaryThemeConfig {
  variant: DiaryThemeVariant;
  editionBadge: string;
  subtitle: string;
  gratitudeEmoji: string;
  gratitudeLabel: string;
  gratitudePlaceholder: string;
  titlePlaceholder: string;
  contentPlaceholder: string;
  signaturePrefix: string;
  moods: readonly DiaryMoodOption[];
  prompts: readonly string[];
  tags: readonly string[];
}

const UZ_MONTHS_GENITIVE = [
  'yanvar',
  'fevral',
  'mart',
  'aprel',
  'may',
  'iyun',
  'iyul',
  'avgust',
  'sentabr',
  'oktabr',
  'noyabr',
  'dekabr',
] as const;

const UZ_MONTHS_SHORT = [
  'yan',
  'fev',
  'mar',
  'apr',
  'may',
  'iyn',
  'iyl',
  'avg',
  'sen',
  'okt',
  'noy',
  'dek',
] as const;

const UZ_WEEKDAYS = [
  'Yakshanba',
  'Dushanba',
  'Seshanba',
  'Chorshanba',
  'Payshanba',
  'Juma',
  'Shanba',
] as const;

const UZ_WEEKDAYS_SHORT = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'] as const;

export const PAPER_STYLE_OPTIONS: ReadonlyArray<{
  id: DiaryPaperStyle;
  label: string;
}> = [
  { id: 'lined', label: 'Chiziqli' },
  { id: 'dotted', label: 'Nuqtali' },
  { id: 'blank', label: 'Toza' },
];

const FEMALE_THEME: DiaryThemeConfig = {
  variant: 'female',
  editionBadge: 'Baxmal nashr',
  subtitle: 'Qalb kechinmalari va iliq xotiralar',
  gratitudeEmoji: '🌷',
  gratitudeLabel: 'Bugun qalbimni iliq qilgan lahza',
  gratitudePlaceholder: 'Masalan: onamning iliq so‘zlari va kechki xushbo‘y choy...',
  titlePlaceholder: 'Bugungi sahifa sarlavhasi...',
  contentPlaceholder:
    'Aziz kundaligim, bugun qalbimdan o‘tgan hislar va xotiralarimni shu yerga yozib qoldiraman...',
  signaturePrefix: 'Samimiyat bilan,',
  moods: [
    { id: 'great', emoji: '✨', label: 'A’lo', dotColor: '#e45a8d' },
    { id: 'happy', emoji: '🌸', label: 'Baxtli', dotColor: '#f59e0b' },
    { id: 'calm', emoji: '☁️', label: 'Xotirjam', dotColor: '#38bdf8' },
    { id: 'thoughtful', emoji: '🌙', label: 'O‘ychan', dotColor: '#a855f7' },
    { id: 'tired', emoji: '🍵', label: 'Charchagan', dotColor: '#fb923c' },
    { id: 'sad', emoji: '🌧️', label: 'G‘amgin', dotColor: '#64748b' },
  ],
  prompts: [
    'Bugun meni tabassum qildirgan eng shirin lahza:',
    'O‘zim uchun bugun qilgan eng yaxshi g‘amxo‘rlik:',
    'Hozir qalbimda qanday orzular va hislar bor?',
    'Bugun kimga va nima uchun chin dildan rahmat aytaman?',
    'Ertangi kunim yanada chiroyli o‘tishi uchun nima qilmoqchiman?',
    'Bugun o‘zim haqimda qanday yangi narsani his qildim?',
  ],
  tags: ['Oila', 'Ilhom', 'Orzu', 'O‘qish', 'Do‘stlar', 'Sayohat', 'Sog‘liq', 'Ibodat', 'Go‘zallik'],
};

const MALE_THEME: DiaryThemeConfig = {
  variant: 'male',
  editionBadge: 'Klassik charm',
  subtitle: 'Fikrlar, kunlik xulosalar va shaxsiy qaydlar',
  gratitudeEmoji: '🏆',
  gratitudeLabel: 'Bugungi asosiy g‘alaba va xulosa',
  gratitudePlaceholder: 'Masalan: muhim vazifani oxirigacha yetkazdim va kechki mashg‘ulot qildim...',
  titlePlaceholder: 'Kun sarlavhasi...',
  contentPlaceholder:
    'Bugungi kun qanday o‘tdi? Qaysi qaror to‘g‘ri bo‘ldi va ertaga nimani kuchaytirish kerak...',
  signaturePrefix: 'Qayd etildi —',
  moods: [
    { id: 'great', emoji: '🔥', label: 'Zo‘r', dotColor: '#d97706' },
    { id: 'happy', emoji: '💪', label: 'Mamnun', dotColor: '#16a34a' },
    { id: 'calm', emoji: '🧭', label: 'Xotirjam', dotColor: '#0284c7' },
    { id: 'thoughtful', emoji: '🧠', label: 'O‘ychan', dotColor: '#6366f1' },
    { id: 'tired', emoji: '⚡', label: 'Charchagan', dotColor: '#ea580c' },
    { id: 'sad', emoji: '⛈️', label: 'Qiyin kun', dotColor: '#64748b' },
  ],
  prompts: [
    'Bugungi eng muhim g‘alabam va olgan darsim:',
    'Ertaga birinchi navbatda hal qiladigan asosiy ishim:',
    'Bugun meni o‘ylantirgan fikr va qabul qilgan qarorim:',
    'Shukur qiladigan asosiy ne’matlarim:',
    'Qaysi odat bugun menga eng ko‘p kuch berdi?',
    'Bir yildan keyingi o‘zimga bugundan qisqa eslatma:',
  ],
  tags: ['Ish', 'G‘oya', 'Sport', 'Oila', 'O‘qish', 'Moliya', 'Sog‘liq', 'Ibodat', 'Do‘stlar'],
};

const NEUTRAL_THEME: DiaryThemeConfig = {
  variant: 'neutral',
  editionBadge: 'Shaxsiy kundalik',
  subtitle: 'Har kungi fikrlar va samimiy xotiralar',
  gratitudeEmoji: '✨',
  gratitudeLabel: 'Bugungi eng yaxshi lahza va shukronalik',
  gratitudePlaceholder: 'Bugun nimadan minnatdor bo‘ldingiz?',
  titlePlaceholder: 'Bugungi sahifa sarlavhasi...',
  contentPlaceholder: 'Bugungi kuningiz qanday o‘tdi? Fikr va xotiralaringizni erkin yozing...',
  signaturePrefix: '—',
  moods: [
    { id: 'great', emoji: '✨', label: 'A’lo', dotColor: '#7c3aed' },
    { id: 'happy', emoji: '😊', label: 'Baxtli', dotColor: '#16a34a' },
    { id: 'calm', emoji: '🌿', label: 'Xotirjam', dotColor: '#0284c7' },
    { id: 'thoughtful', emoji: '🌙', label: 'O‘ychan', dotColor: '#6366f1' },
    { id: 'tired', emoji: '☕', label: 'Charchagan', dotColor: '#ea580c' },
    { id: 'sad', emoji: '🌧️', label: 'G‘amgin', dotColor: '#64748b' },
  ],
  prompts: [
    'Bugun eng ko‘p nimadan minnatdorman?',
    'Bugungi eng muhim kichik g‘alabam:',
    'Ertaga albatta amalga oshirmoqchi bo‘lgan ishim:',
    'Hozir o‘zimni qanday his qilyapman?',
  ],
  tags: ['Oila', 'Ish', 'O‘qish', 'Sog‘liq', 'Ilhom', 'Do‘stlar', 'Sport', 'Ibodat', 'G‘oya'],
};

export function resolveDiaryTheme(gender: UserGender | null | undefined): DiaryThemeConfig {
  if (gender === 'female') return FEMALE_THEME;
  if (gender === 'male') return MALE_THEME;
  return NEUTRAL_THEME;
}

export function getMoodMeta(
  theme: DiaryThemeConfig,
  mood: DiaryMood,
): DiaryMoodOption {
  return theme.moods.find((item) => item.id === mood) ?? theme.moods[2]!;
}

export function getLocalIsoDate(timezone: string, now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to UTC
  }
  return now.toISOString().slice(0, 10);
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function formatDiaryFullDate(isoDate: string): {
  dayNumber: string;
  monthYear: string;
  shortMonth: string;
  weekday: string;
  fullLine: string;
} {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  const monthName = UZ_MONTHS_GENITIVE[(m! - 1) % 12] ?? '';
  const shortMonth = UZ_MONTHS_SHORT[(m! - 1) % 12] ?? '';
  const weekday = UZ_WEEKDAYS[dt.getUTCDay()] ?? '';
  return {
    dayNumber: String(d!),
    monthYear: `${monthName}, ${y}`,
    shortMonth,
    weekday,
    fullLine: `${d}-${monthName}, ${y} · ${weekday}`,
  };
}

export function buildDateStrip(
  centerDate: string,
  todayDate: string,
): Array<{
  isoDate: string;
  dayNumber: number;
  weekdayShort: string;
  isToday: boolean;
  isFuture: boolean;
}> {
  const result = [];
  for (let offset = -5; offset <= 1; offset += 1) {
    const isoDate = shiftIsoDate(centerDate, offset);
    if (isoDate > todayDate) continue;
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y!, m! - 1, d!));
    result.push({
      isoDate,
      dayNumber: d!,
      weekdayShort: UZ_WEEKDAYS_SHORT[dt.getUTCDay()] ?? '',
      isToday: isoDate === todayDate,
      isFuture: isoDate > todayDate,
    });
  }
  // Always aim to return 7 recent days up to today if centerDate is today
  while (result.length < 7) {
    const earliest = result[0]?.isoDate ?? todayDate;
    const prev = shiftIsoDate(earliest, -1);
    const [y, m, d] = prev.split('-').map(Number);
    const dt = new Date(Date.UTC(y!, m! - 1, d!));
    result.unshift({
      isoDate: prev,
      dayNumber: d!,
      weekdayShort: UZ_WEEKDAYS_SHORT[dt.getUTCDay()] ?? '',
      isToday: prev === todayDate,
      isFuture: false,
    });
  }
  return result;
}

export function getTimeOfDayBadge(timezone: string, now: Date = new Date()): string {
  let hour = now.getHours();
  try {
    const rawHour = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hour: 'numeric',
      hour12: false,
    }).format(now);
    const parsed = Number.parseInt(rawHour, 10);
    if (Number.isFinite(parsed)) hour = parsed % 24;
  } catch {
    // fallback
  }
  if (hour >= 5 && hour < 12) return 'Tonggi qayd';
  if (hour >= 12 && hour < 17) return 'Kunduzgi qayd';
  if (hour >= 17 && hour < 22) return 'Oqshomgi qayd';
  return 'Tungi xotira';
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function formatDiaryOwnerTitle(name: string): string {
  const clean = name.trim().split(/\s+/)[0] || '';
  if (!clean) return 'Shaxsiy kundaligim';
  return `${clean}ning kundaligi`;
}

export interface DiaryDraft {
  title: string;
  content: string;
  mood: DiaryMood;
  gratitude: string;
  tags: string[];
  paper_style: DiaryPaperStyle;
  is_favorite: boolean;
}

export function draftFromEntry(
  entry: DiaryEntry | undefined,
  defaultPaperStyle: DiaryPaperStyle = 'lined',
): DiaryDraft {
  if (!entry) {
    return {
      title: '',
      content: '',
      mood: 'calm',
      gratitude: '',
      tags: [],
      paper_style: defaultPaperStyle,
      is_favorite: false,
    };
  }
  return {
    title: entry.title,
    content: entry.content,
    mood: entry.mood,
    gratitude: entry.gratitude ?? '',
    tags: [...entry.tags],
    paper_style: entry.paper_style,
    is_favorite: entry.is_favorite,
  };
}
