import { Pool, type PoolConfig } from '@neondatabase/serverless';
import { drizzle, type NeonDatabase } from 'drizzle-orm/neon-serverless';
import type { AppBindings } from '../env.js';
import * as schema from './schema.js';

export type DatabaseSchema = typeof schema;
export type Database = NeonDatabase<DatabaseSchema> & { $client: Pool };
export type DatabaseTransaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export interface DatabaseClientHandle {
  db: Database;
  pool: Pool;
  close: () => Promise<void>;
}

export interface CreateDbPoolOptions {
  max?: number;
  connectionTimeoutMillis?: number;
  idleTimeoutMillis?: number;
}

const DEFAULT_WORKER_POOL_OPTIONS: Required<CreateDbPoolOptions> = {
  max: 1,
  connectionTimeoutMillis: 10_000,
  idleTimeoutMillis: 5_000,
};

/**
 * Environment binding ichidan DATABASE_URL ni xavfsiz o'qib tekshiradi.
 * Connection string hech qachon kodga yozilmaydi va logga chiqarilmaydi.
 */
export function getDatabaseUrl(bindings: Pick<AppBindings, 'DATABASE_URL'>): string {
  const url = bindings.DATABASE_URL?.trim();
  if (!url) {
    throw new Error('DATABASE_URL environment binding is required');
  }
  return url;
}

/**
 * Cloudflare Workers uchun request-scoped Neon WebSocket Pool yaratadi.
 * Workers muhitida har bir request/scheduled chaqiruvdan keyin pool.end() chaqirilishi shart.
 */
export function createDbPool(databaseUrl: string, options?: CreateDbPoolOptions): Pool {
  const config: PoolConfig = {
    connectionString: databaseUrl,
    max: options?.max ?? DEFAULT_WORKER_POOL_OPTIONS.max,
    connectionTimeoutMillis:
      options?.connectionTimeoutMillis ?? DEFAULT_WORKER_POOL_OPTIONS.connectionTimeoutMillis,
    idleTimeoutMillis:
      options?.idleTimeoutMillis ?? DEFAULT_WORKER_POOL_OPTIONS.idleTimeoutMillis,
  };

  return new Pool(config);
}

/**
 * Neon WebSocket Pool ustida Drizzle ORM mijozini yaratadi (interaktiv tranzaksiyalar va
 * SELECT ... FOR UPDATE qulflari uchun mos).
 */
export function createDb(
  databaseUrl: string,
  options?: CreateDbPoolOptions,
): DatabaseClientHandle {
  const pool = createDbPool(databaseUrl, options);
  const db = drizzle(pool, { schema });

  return {
    db,
    pool,
    close: async () => {
      await pool.end();
    },
  };
}

/**
 * Request-scoped Neon Pool lifecycle boshqaruvi:
 * callback muvaffaqiyatli tugasa ham, xato bersa ham pool.end() kafolatlanadi.
 */
export async function withDb<T>(
  bindings: Pick<AppBindings, 'DATABASE_URL'>,
  fn: (db: Database) => Promise<T>,
  options?: CreateDbPoolOptions,
): Promise<T> {
  const databaseUrl = getDatabaseUrl(bindings);
  const handle = createDb(databaseUrl, options);

  try {
    return await fn(handle.db);
  } finally {
    await handle.close();
  }
}

/**
 * Interaktiv PostgreSQL tranzaksiyasi (BEGIN / COMMIT / ROLLBACK + SELECT ... FOR UPDATE)
 * va kafolatlangan Pool tozalash.
 */
export async function withTransaction<T>(
  bindings: Pick<AppBindings, 'DATABASE_URL'>,
  fn: (tx: DatabaseTransaction) => Promise<T>,
  options?: CreateDbPoolOptions,
): Promise<T> {
  return withDb(bindings, (db) => db.transaction(fn), options);
}
