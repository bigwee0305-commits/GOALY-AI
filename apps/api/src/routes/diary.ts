import {
  listDiaryEntriesQuerySchema,
  removeDiaryPinSchema,
  setDiaryPinSchema,
  upsertDiaryEntrySchema,
  uuidSchema,
  verifyDiaryPinSchema,
  type ApiSuccessResponse,
  type DeleteDiaryEntryResponse,
  type DiaryEntry,
  type DiaryMood,
  type DiaryPaperStyle,
  type DiaryPinStatusResponse,
  type DiaryStatsSummary,
  type ListDiaryEntriesResponse,
  type UpsertDiaryEntryResponse,
  type VerifyDiaryPinResponse,
} from '@goaly/shared';
import { Hono, type Context } from 'hono';
import { bytesToHex, hmacSha256, timingSafeEqualStrings, utf8ToBytes } from '../auth/crypto.js';
import { requireAuth } from '../auth/middleware.js';
import { getD1Database, type D1Row } from '../db/d1.js';
import { createDiaryRepository, createUserRepository } from '../db/repositories.js';
import { addDays, getLocalDate } from '../domain/timezone.js';
import type { AppEnv } from '../env.js';
import { apiError, parseJsonBody, zodDetails } from './http-helpers.js';

export const diaryRoutes = new Hono<AppEnv>();

diaryRoutes.use('/diary', requireAuth);
diaryRoutes.use('/diary/*', requireAuth);

function toPublicDiaryEntry(row: D1Row): DiaryEntry {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    entry_date: String(row.entry_date),
    title: String(row.title ?? ''),
    content: String(row.content ?? ''),
    mood: String(row.mood ?? 'calm') as DiaryMood,
    gratitude: row.gratitude == null ? null : String(row.gratitude),
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    paper_style: String(row.paper_style ?? 'lined') as DiaryPaperStyle,
    is_favorite: Boolean(row.is_favorite),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function computeDiaryStats(
  entries: readonly DiaryEntry[],
  todayDate: string,
): DiaryStatsSummary {
  const dateSet = new Set(entries.map((entry) => entry.entry_date));
  let streak = 0;
  let cursor = dateSet.has(todayDate) ? todayDate : addDays(todayDate, -1);
  while (dateSet.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }

  let favoriteCount = 0;
  const moodCounts = new Map<DiaryMood, number>();
  for (const entry of entries) {
    if (entry.is_favorite) favoriteCount += 1;
    moodCounts.set(entry.mood, (moodCounts.get(entry.mood) ?? 0) + 1);
  }

  let topMood: DiaryMood | null = null;
  let topCount = 0;
  for (const [mood, count] of moodCounts.entries()) {
    if (count > topCount) {
      topMood = mood;
      topCount = count;
    }
  }

  return {
    total_entries: entries.length,
    current_streak_days: streak,
    favorite_count: favoriteCount,
    top_mood: topMood,
  };
}

diaryRoutes.get('/diary', async (c) => {
  const rawQuery: Record<string, string> = {};
  for (const key of ['limit', 'mood', 'favorite', 'search'] as const) {
    const val = c.req.query(key);
    if (val !== undefined && val !== '') rawQuery[key] = val;
  }

  const parsed = listDiaryEntriesQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Kundalik filtrlari noto‘g‘ri.', zodDetails(parsed.error));
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const repo = createDiaryRepository(db);

  const [filteredRows, allRows] = await Promise.all([
    repo.listForUser(user.id, parsed.data),
    repo.listAllForUser(user.id),
  ]);

  const items = filteredRows.map(toPublicDiaryEntry);
  const allEntries = allRows.map(toPublicDiaryEntry);
  const todayDate = getLocalDate(new Date(), user.timezone);
  const stats = computeDiaryStats(allEntries, todayDate);

  const response: ApiSuccessResponse<ListDiaryEntriesResponse> = {
    ok: true,
    data: { items, stats },
  };
  return c.json(response, 200);
});

diaryRoutes.put('/diary', async (c) => {
  const json = await parseJsonBody(c);
  if (!json.ok) return json.response;

  const parsed = upsertDiaryEntrySchema.safeParse(json.data);
  if (!parsed.success) {
    return apiError(
      c,
      400,
      'VALIDATION_ERROR',
      'Kundalik ma’lumotlari noto‘g‘ri.',
      zodDetails(parsed.error),
    );
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const repo = createDiaryRepository(db);
  const now = new Date().toISOString();

  const savedRow = await repo.upsertForUser({
    id: crypto.randomUUID(),
    user_id: user.id,
    entry_date: parsed.data.entry_date,
    title: parsed.data.title,
    content: parsed.data.content,
    mood: parsed.data.mood,
    gratitude: parsed.data.gratitude ?? null,
    tags: parsed.data.tags,
    paper_style: parsed.data.paper_style,
    is_favorite: parsed.data.is_favorite,
    now,
  });

  if (!savedRow) {
    return apiError(c, 500, 'INTERNAL_SERVER_ERROR', 'Kundalik sahifasini saqlab bo‘lmadi.');
  }

  const allRows = await repo.listAllForUser(user.id);
  const todayDate = getLocalDate(new Date(), user.timezone);
  const stats = computeDiaryStats(allRows.map(toPublicDiaryEntry), todayDate);

  const response: ApiSuccessResponse<UpsertDiaryEntryResponse> = {
    ok: true,
    data: { entry: toPublicDiaryEntry(savedRow), stats },
  };
  return c.json(response, 200);
});

async function hashDiaryPin(userId: string, pin: string): Promise<string> {
  const bytes = await hmacSha256(utf8ToBytes(`goaly-diary-pin:${userId}`), utf8ToBytes(pin));
  return bytesToHex(bytes);
}

diaryRoutes.post('/diary/pin', async (c) => {
  const json = await parseJsonBody(c);
  if (!json.ok) return json.response;

  const parsed = setDiaryPinSchema.safeParse(json.data);
  if (!parsed.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'PIN-kod noto‘g‘ri.', zodDetails(parsed.error));
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const userRepo = createUserRepository(db);
  const row = await userRepo.findById(user.id);
  const existingHash = row?.diary_pin_hash ? String(row.diary_pin_hash) : null;

  if (existingHash) {
    if (!parsed.data.current_pin) {
      return apiError(c, 400, 'VALIDATION_ERROR', 'PIN-kodni o‘zgartirish uchun joriy PIN kerak.');
    }
    const candidateHash = await hashDiaryPin(user.id, parsed.data.current_pin);
    const matches = await timingSafeEqualStrings(candidateHash, existingHash);
    if (!matches) {
      return apiError(c, 403, 'INVALID_PIN', 'Joriy PIN-kod noto‘g‘ri.');
    }
  }

  const nextHash = await hashDiaryPin(user.id, parsed.data.pin);
  await userRepo.setDiaryPinHash(user.id, nextHash, new Date().toISOString());

  const response: ApiSuccessResponse<DiaryPinStatusResponse> = {
    ok: true,
    data: { has_diary_pin: true },
  };
  return c.json(response, 200);
});

diaryRoutes.post('/diary/pin/verify', async (c) => {
  const json = await parseJsonBody(c);
  if (!json.ok) return json.response;

  const parsed = verifyDiaryPinSchema.safeParse(json.data);
  if (!parsed.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'PIN-kod 4 ta raqam bo‘lishi kerak.', zodDetails(parsed.error));
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const row = await createUserRepository(db).findById(user.id);
  const existingHash = row?.diary_pin_hash ? String(row.diary_pin_hash) : null;

  if (!existingHash) {
    const response: ApiSuccessResponse<VerifyDiaryPinResponse> = {
      ok: true,
      data: { unlocked: true },
    };
    return c.json(response, 200);
  }

  const candidateHash = await hashDiaryPin(user.id, parsed.data.pin);
  const matches = await timingSafeEqualStrings(candidateHash, existingHash);
  if (!matches) {
    return apiError(c, 403, 'INVALID_PIN', 'PIN-kod noto‘g‘ri. Qayta urinib ko‘ring.');
  }

  const response: ApiSuccessResponse<VerifyDiaryPinResponse> = {
    ok: true,
    data: { unlocked: true },
  };
  return c.json(response, 200);
});

async function handleRemoveDiaryPin(c: Context<AppEnv>) {
  const json = await parseJsonBody(c);
  if (!json.ok) return json.response;

  const parsed = removeDiaryPinSchema.safeParse(json.data);
  if (!parsed.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'PIN-kodni o‘chirish uchun joriy PIN kerak.', zodDetails(parsed.error));
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const userRepo = createUserRepository(db);
  const row = await userRepo.findById(user.id);
  const existingHash = row?.diary_pin_hash ? String(row.diary_pin_hash) : null;

  if (existingHash) {
    const candidateHash = await hashDiaryPin(user.id, parsed.data.current_pin);
    const matches = await timingSafeEqualStrings(candidateHash, existingHash);
    if (!matches) {
      return apiError(c, 403, 'INVALID_PIN', 'Joriy PIN-kod noto‘g‘ri.');
    }
  }

  await userRepo.setDiaryPinHash(user.id, null, new Date().toISOString());
  const response: ApiSuccessResponse<DiaryPinStatusResponse> = {
    ok: true,
    data: { has_diary_pin: false },
  };
  return c.json(response, 200);
}

diaryRoutes.post('/diary/pin/remove', handleRemoveDiaryPin);
diaryRoutes.delete('/diary/pin', handleRemoveDiaryPin);

diaryRoutes.delete('/diary/:id', async (c) => {
  const idParsed = uuidSchema.safeParse(c.req.param('id'));
  if (!idParsed.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Kundalik sahifa ID noto‘g‘ri.');
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const repo = createDiaryRepository(db);

  const deleted = await repo.deleteForUser(user.id, idParsed.data);
  if (!deleted) {
    return apiError(c, 404, 'NOT_FOUND', 'Kundalik sahifasi topilmadi.');
  }

  const allRows = await repo.listAllForUser(user.id);
  const todayDate = getLocalDate(new Date(), user.timezone);
  const stats = computeDiaryStats(allRows.map(toPublicDiaryEntry), todayDate);

  const response: ApiSuccessResponse<DeleteDiaryEntryResponse> = {
    ok: true,
    data: { id: idParsed.data, deleted: true, stats },
  };
  return c.json(response, 200);
});
