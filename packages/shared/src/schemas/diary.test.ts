import { describe, expect, it } from 'vitest';
import { listDiaryEntriesQuerySchema, upsertDiaryEntrySchema } from './diary.js';

describe('diary schemas', () => {
  it('validates a complete diary entry payload and applies defaults', () => {
    const res = upsertDiaryEntrySchema.safeParse({
      entry_date: '2026-12-25',
      title: '  Ajoyib oqshom  ',
      content: 'Bugun juda mazmunli kun bo‘ldi.',
      mood: 'happy',
      gratitude: '  Oilam va sog‘lig‘im uchun shukur  ',
      tags: ['Oila', 'Ilhom'],
      paper_style: 'lined',
      is_favorite: true,
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.title).toBe('Ajoyib oqshom');
      expect(res.data.gratitude).toBe('Oilam va sog‘lig‘im uchun shukur');
    }

    const minimal = upsertDiaryEntrySchema.safeParse({
      entry_date: '2026-12-25',
      content: 'Qisqa qaydnoma',
    });
    expect(minimal.success).toBe(true);
    if (minimal.success) {
      expect(minimal.data.mood).toBe('calm');
      expect(minimal.data.paper_style).toBe('lined');
      expect(minimal.data.tags).toEqual([]);
      expect(minimal.data.is_favorite).toBe(false);
    }
  });

  it('rejects blank content, invalid date, or invalid mood', () => {
    expect(
      upsertDiaryEntrySchema.safeParse({ entry_date: '2026-12-25', content: '   ' }).success,
    ).toBe(false);
    expect(
      upsertDiaryEntrySchema.safeParse({ entry_date: '2026-02-30', content: 'Test' }).success,
    ).toBe(false);
    expect(
      upsertDiaryEntrySchema.safeParse({
        entry_date: '2026-12-25',
        content: 'Test',
        mood: 'angry',
      }).success,
    ).toBe(false);
  });

  it('parses list query filters cleanly', () => {
    const res = listDiaryEntriesQuerySchema.safeParse({
      limit: '30',
      mood: 'great',
      favorite: 'true',
      search: 'kitob',
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data).toEqual({
        limit: 30,
        mood: 'great',
        favorite: true,
        search: 'kitob',
      });
    }
  });
});
