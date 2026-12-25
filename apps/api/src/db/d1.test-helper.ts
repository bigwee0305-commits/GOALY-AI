import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { D1Database, D1Result, D1Statement, SqlValue } from './d1.js';

const MIGRATION_PATH = resolve(import.meta.dirname, '../../migrations/d1/0001_initial.sql');

class LocalStatement implements D1Statement {
  private values: SqlValue[] = [];
  constructor(
    private readonly connection: DatabaseSync,
    private readonly sql: string,
  ) {}

  bind(...values: SqlValue[]): D1Statement {
    this.values = values;
    return this;
  }

  async all<T>(): Promise<D1Result<T>> {
    const results = this.connection.prepare(this.sql).all(...this.values) as T[];
    return { results, success: true };
  }

  async first<T>(): Promise<T | null> {
    return (this.connection.prepare(this.sql).get(...this.values) as T | undefined) ?? null;
  }

  async run<T>(): Promise<D1Result<T>> {
    const prepared = this.connection.prepare(this.sql);
    const hasReturning = /\bRETURNING\b/i.test(this.sql);
    const results = hasReturning ? (prepared.all(...this.values) as T[]) : [];
    if (!hasReturning) prepared.run(...this.values);
    return { results, success: true };
  }
}

class LocalD1Database implements D1Database {
  constructor(private readonly connection: DatabaseSync) {}

  prepare(sql: string): D1Statement {
    return new LocalStatement(this.connection, sql);
  }

  async batch<T>(statements: D1Statement[]): Promise<D1Result<T>[]> {
    this.connection.exec('BEGIN');
    try {
      const results: D1Result<T>[] = [];
      for (const stmt of statements) {
        results.push(await stmt.run<T>());
      }
      this.connection.exec('COMMIT');
      return results;
    } catch (error) {
      this.connection.exec('ROLLBACK');
      throw error;
    }
  }
}

export async function createTestD1(): Promise<{ db: D1Database; close: () => void }> {
  const sqlite = new DatabaseSync(':memory:');
  const sql = await readFile(MIGRATION_PATH, 'utf8');
  sqlite.exec(sql);
  return {
    db: new LocalD1Database(sqlite),
    close: () => sqlite.close(),
  };
}
