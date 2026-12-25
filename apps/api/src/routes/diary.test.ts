import type {
  ApiSuccessResponse,
  DeleteDiaryEntryResponse,
  ListDiaryEntriesResponse,
  TelegramAuthResponse,
  UpsertDiaryEntryResponse,
} from '@goaly/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../app.js';
import { signTelegramInitData } from '../auth/auth.test.js';
import type { D1Database } from '../db/d1.js';
import { createTestD1 } from '../db/d1.test-helper.js';

const TEST_BOT_TOKEN = '123456789:TEST_BOT_SECRET_TOKEN_FOR_UNIT_TESTS';
const TEST_JWT_SECRET = 'test-jwt-secret-key-at-least-32-chars-long';

async function authToken(
  env: { DB: D1Database; BOT_TOKEN: string; JWT_SECRET: string },
  telegramId: number,
  firstName: string,
) {
  const initData = await signTelegramInitData(
    {
      auth_date: String(Math.floor(Date.now() / 1000) - 5),
      user: JSON.stringify({ id: telegramId, first_name: firstName, language_code: 'uz' }),
    },
    TEST_BOT_TOKEN,
  );
  const res = await app.request(
    '/api/v1/auth/telegram',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ init_data: initData, timezone: 'Asia/Tashkent' }),
    },
    env,
  );
  const body = (await res.json()) as ApiSuccessResponse<TelegramAuthResponse>;
  return body.data.token;
}

describe('Personal Diary API (/api/v1/diary)', () => {
  let db: D1Database;
  let close: () => void;

  beforeAll(async () => {
    const testDb = await createTestD1();
    db = testDb.db;
    close = testDb.close;
  });

  afterAll(() => close());

  it('supports create, same-day upsert, filtering, deletion, and strict cross-user isolation', async () => {
    const env = { DB: db, BOT_TOKEN: TEST_BOT_TOKEN, JWT_SECRET: TEST_JWT_SECRET };
    const tokenA = await authToken(env, 991001, 'Madina');
    const tokenB = await authToken(env, 991002, 'Jasur');

    // 1. Create entry for User A
    const createRes = await app.request(
      '/api/v1/diary',
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({
          entry_date: '2026-12-25',
          title: 'Qishki oqshom',
          content: 'Bugun juda sokin va ilhomli kun bo‘ldi.',
          mood: 'happy',
          gratitude: 'Oilamning iliq tabassumi uchun rahmat.',
          tags: ['Oila', 'Ilhom'],
          paper_style: 'lined',
          is_favorite: true,
        }),
      },
      env,
    );
    expect(createRes.status).toBe(200);
    const created = (await createRes.json()) as ApiSuccessResponse<UpsertDiaryEntryResponse>;
    expect(created.data.entry.title).toBe('Qishki oqshom');
    expect(created.data.entry.is_favorite).toBe(true);
    expect(created.data.stats.total_entries).toBe(1);
    expect(created.data.stats.favorite_count).toBe(1);
    expect(created.data.stats.top_mood).toBe('happy');

    // 2. Upsert same date updates in place instead of creating duplicate
    const updateRes = await app.request(
      '/api/v1/diary',
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({
          entry_date: '2026-12-25',
          title: 'Qishki oqshom (yangilandi)',
          content: 'Kechqurun choy ustida yangi reja tuzdim.',
          mood: 'great',
          tags: ['Oila', 'G‘oya'],
          paper_style: 'dotted',
          is_favorite: true,
        }),
      },
      env,
    );
    expect(updateRes.status).toBe(200);
    const updated = (await updateRes.json()) as ApiSuccessResponse<UpsertDiaryEntryResponse>;
    expect(updated.data.entry.id).toBe(created.data.entry.id);
    expect(updated.data.entry.paper_style).toBe('dotted');
    expect(updated.data.stats.total_entries).toBe(1);

    // 3. User B cannot see or delete User A's private diary entry
    const listB = await app.request(
      '/api/v1/diary',
      { headers: { Authorization: `Bearer ${tokenB}` } },
      env,
    );
    const listBBody = (await listB.json()) as ApiSuccessResponse<ListDiaryEntriesResponse>;
    expect(listBBody.data.items).toHaveLength(0);

    const idorDelete = await app.request(
      `/api/v1/diary/${created.data.entry.id}`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${tokenB}` } },
      env,
    );
    expect(idorDelete.status).toBe(404);

    // 4. Filter by favorite + search works for User A
    const searchA = await app.request(
      '/api/v1/diary?favorite=true&search=choy',
      { headers: { Authorization: `Bearer ${tokenA}` } },
      env,
    );
    const searchABody = (await searchA.json()) as ApiSuccessResponse<ListDiaryEntriesResponse>;
    expect(searchABody.data.items).toHaveLength(1);

    // 5. User A deletes own entry
    const delA = await app.request(
      `/api/v1/diary/${created.data.entry.id}`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${tokenA}` } },
      env,
    );
    expect(delA.status).toBe(200);
    const delABody = (await delA.json()) as ApiSuccessResponse<DeleteDiaryEntryResponse>;
    expect(delABody.data.deleted).toBe(true);
    expect(delABody.data.stats.total_entries).toBe(0);
  });
});
