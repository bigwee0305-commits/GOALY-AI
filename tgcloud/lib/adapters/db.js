import { db as sdkDbDefault } from 'sdk';

/**
 * Telegram Serverless Database Adapter (`tgcloud/lib/adapters/db.js`).
 *
 * Faqat `@tgcloud/cli@0.3.0` rasmiy `tgcloud-sdk.md` hujjatida tasdiqlangan raw SQL
 * interfeysini (`db.run`, `db.get`, `db.all`) ajratib beradi.
 *
 * Muhim runtime qoidalari:
 * - `db.transaction()` SDK v0.3.0 da MAVJUD EMAS — adapterda transaction emulyatsiya qilinmaydi.
 * - Raw metodlar SQLite qiymatlarini konvertatsiyasiz qaytaradi (`0/1` boolean, JSON string).
 * - ESLATMA (cloud smoke-test zarur): `db.run(queryString, namedParams)` ning `UPDATE ... RETURNING *`
 *   va `INSERT ... SELECT ... ON CONFLICT (...) DO NOTHING RETURNING *` uchun `rows` qaytarishi
 *   lokal SQLite 3 (`node:sqlite`) da tekshirilgan, ammo waitlist ochilgach cloud runtime'da
 *   alohida smoke-test bilan tasdiqlanishi shart.
 */

export function toSqlBool(value) {
  return value ? 1 : 0;
}

export function fromSqlBool(value) {
  return value === 1 || value === true;
}

export function toSqlJson(value) {
  if (value === undefined || value === null) return null;
  return JSON.stringify(value);
}

export function fromSqlJson(value, fallback = null) {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'string') return value;
  return JSON.parse(value);
}

export function createTgCloudDbAdapter(sdkDb = sdkDbDefault) {
  return {
    async run(query, params = {}) {
      const res = await sdkDb.run(query, params);
      return {
        rowsAffected: Number(res?.rowsAffected ?? 0),
        lastInsertRowid: res?.lastInsertRowid ?? 0,
        rows: Array.isArray(res?.rows) ? res.rows : [],
      };
    },

    async get(query, params = {}) {
      const row = await sdkDb.get(query, params);
      return row ?? null;
    },

    async all(query, params = {}) {
      const rows = await sdkDb.all(query, params);
      return Array.isArray(rows) ? rows : [];
    },
  };
}
