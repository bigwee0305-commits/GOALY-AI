import { z } from 'zod';
import { DIARY_MOODS, DIARY_PAPER_STYLES } from '../constants/index.js';
import { isoDateSchema, isoDateTimeSchema, uuidSchema } from './primitives.js';

export const diaryMoodSchema = z.enum(DIARY_MOODS);
export const diaryPaperStyleSchema = z.enum(DIARY_PAPER_STYLES);

export const diaryTagSchema = z
  .string()
  .trim()
  .min(1, { error: 'Teg bo‘sh bo‘lmasligi kerak' })
  .max(28, { error: 'Teg 28 belgidan oshmasligi kerak' });

export const diaryEntrySchema = z.object({
  id: uuidSchema,
  user_id: uuidSchema,
  entry_date: isoDateSchema,
  title: z.string().max(140),
  content: z.string().max(12_000),
  mood: diaryMoodSchema,
  gratitude: z.string().max(500).nullable(),
  tags: z.array(diaryTagSchema).max(8),
  paper_style: diaryPaperStyleSchema,
  is_favorite: z.boolean(),
  created_at: isoDateTimeSchema,
  updated_at: isoDateTimeSchema,
});

export const upsertDiaryEntrySchema = z
  .object({
    entry_date: isoDateSchema,
    title: z
      .string()
      .trim()
      .max(140, { error: 'Sarlavha 140 belgidan oshmasligi kerak' })
      .optional()
      .default(''),
    content: z
      .string()
      .trim()
      .min(1, { error: 'Kundalik matni bo‘sh bo‘lmasligi kerak' })
      .max(12_000, { error: 'Kundalik matni 12 000 belgidan oshmasligi kerak' }),
    mood: diaryMoodSchema.optional().default('calm'),
    gratitude: z
      .string()
      .trim()
      .max(500, { error: 'Shukronalik matni 500 belgidan oshmasligi kerak' })
      .transform((value) => (value.length === 0 ? null : value))
      .nullable()
      .optional(),
    tags: z
      .array(diaryTagSchema)
      .max(8, { error: 'Ko‘pi bilan 8 ta teg tanlash mumkin' })
      .optional()
      .default([]),
    paper_style: diaryPaperStyleSchema.optional().default('lined'),
    is_favorite: z.boolean().optional().default(false),
  })
  .strict();

export const listDiaryEntriesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(60),
  mood: diaryMoodSchema.optional(),
  favorite: z
    .union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')])
    .optional(),
  search: z.string().trim().max(80).optional(),
});
