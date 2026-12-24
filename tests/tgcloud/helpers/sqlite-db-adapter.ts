import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import * as schemaModule from '../../../tgcloud/schema.js';
import { compileTableToSqliteDdl, type TableDescriptor } from './tgcloud-sdk-harness.js';

export interface SqliteTestDbAdapter {
  run(
    query: string,
    params?: Record<string, unknown>,
  ): Promise<{ rowsAffected: number; lastInsertRowid: number; rows: Record<string, unknown>[] }>;
  get(query: string, params?: Record<string, unknown>): Promise<Record<string, unknown> | null>;
  all(query: string, params?: Record<string, unknown>): Promise<Record<string, unknown>[]>;
  close(): void;
  readonly sqlite: DatabaseSync;
}

function normalizeParams(params: Record<string, unknown> = {}): Record<string, SQLInputValue> {
  const out: Record<string, SQLInputValue> = {};
  for (const [key, value] of Object.entries(params)) {
    out[key] = (value === undefined ? null : value) as SQLInputValue;
  }
  return out;
}

function cloneRow(row: unknown): Record<string, unknown> {
  return { ...(row as Record<string, unknown>) };
}

/**
 * Real in-memory SQLite 3 test adapter compiled directly from `tgcloud/schema.js`.
 *
 * Parity with Telegram Serverless SQLite:
 * - `PRAGMA foreign_keys = OFF` (explicitly matching platform runtime)
 * - Every table runs with `STRICT`, all 82 `CHECK` constraints, and all unique/partial indexes
 * - Supports `:named` params and `RETURNING` rows matching `tgcloud-sdk.md` `db.run/get/all`
 */
export function createSqliteTestDbAdapter(): SqliteTestDbAdapter {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = OFF;');

  const tables = [
    schemaModule.users,
    schemaModule.goals,
    schemaModule.milestones,
    schemaModule.tasks,
    schemaModule.checkIns,
    schemaModule.reminderDeliveries,
  ] as unknown as TableDescriptor[];

  for (const tbl of tables) {
    for (const ddl of compileTableToSqliteDdl(tbl)) {
      sqlite.exec(ddl);
    }
  }

  return {
    sqlite,

    async run(query: string, params: Record<string, unknown> = {}) {
      const stmt = sqlite.prepare(query);
      const bound = normalizeParams(params);
      if (/\bRETURNING\b/i.test(query)) {
        const rows = stmt.all(bound).map(cloneRow);
        return {
          rowsAffected: rows.length,
          lastInsertRowid: 0,
          rows,
        };
      }
      const info = stmt.run(bound);
      return {
        rowsAffected: Number(info.changes ?? 0),
        lastInsertRowid: Number(info.lastInsertRowid ?? 0),
        rows: [],
      };
    },

    async get(query: string, params: Record<string, unknown> = {}) {
      const stmt = sqlite.prepare(query);
      const row = stmt.get(normalizeParams(params));
      return row ? cloneRow(row) : null;
    },

    async all(query: string, params: Record<string, unknown> = {}) {
      const stmt = sqlite.prepare(query);
      return stmt.all(normalizeParams(params)).map(cloneRow);
    },

    close() {
      sqlite.close();
    },
  };
}
