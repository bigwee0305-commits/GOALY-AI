/** Minimal D1 surface used by the repositories; mirrors Cloudflare's positional bind API. */
export type SqlValue = string | number | null | Uint8Array;
export interface D1Result<T = Record<string, unknown>> {
  results?: T[];
  success: boolean;
  meta?: { changes?: number; last_row_id?: number };
}
export interface D1Statement {
  bind(...values: SqlValue[]): D1Statement;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  first<T = Record<string, unknown>>(columnName?: string): Promise<T | null>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}
export interface D1Database {
  prepare(query: string): D1Statement;
  batch<T = Record<string, unknown>>(statements: D1Statement[]): Promise<D1Result<T>[]>;
}

import type { AppBindings } from '../env.js';

export function getD1Database(bindings: Pick<AppBindings, 'DB'>): D1Database {
  if (!bindings.DB) throw new Error('DB D1 binding is required');
  return bindings.DB as unknown as D1Database;
}

export type D1Row = Record<string, unknown>;
export function statement(db: D1Database, sql: string, values: readonly SqlValue[] = []): D1Statement {
  return db.prepare(sql).bind(...values);
}
export async function all<T extends D1Row>(db: D1Database, sql: string, values: readonly SqlValue[] = []): Promise<T[]> {
  const result = await statement(db, sql, values).all<T>();
  return result.results ?? [];
}
export async function first<T extends D1Row>(db: D1Database, sql: string, values: readonly SqlValue[] = []): Promise<T | null> {
  return statement(db, sql, values).first<T>();
}
export async function run<T extends D1Row>(db: D1Database, sql: string, values: readonly SqlValue[] = []): Promise<T[]> {
  const result = await statement(db, sql, values).run<T>();
  return result.results ?? [];
}
