import { z } from 'zod';
import { STATS_RANGES } from '../constants/index.js';

export const statsRangeSchema = z.enum(STATS_RANGES);

export const statsOverviewQuerySchema = z
  .object({
    range: statsRangeSchema.default('30d'),
  })
  .strict();
