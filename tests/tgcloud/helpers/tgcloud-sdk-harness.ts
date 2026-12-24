/**
 * Minimal local Vitest harness strictly mirroring ONLY officially documented
 * @tgcloud/cli@0.3.0 `sdk` and `sdk/db` schema/error surfaces from
 * `node_modules/@tgcloud/cli/src/templates/docs/tgcloud-sdk.md`.
 *
 * Deliberate runtime parity rules:
 * - NO `db.transaction` (not present in SDK 0.3.0)
 * - NO `env` / `secrets` (not present in SDK 0.3.0)
 * - `.references()` and `foreignKey()` THROW when called (same as real runtime)
 * - `EndpointError` enforces string `description` and plain-object `parameters`
 */

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export class EndpointError extends Error {
  readonly description: string;
  readonly parameters?: Record<string, unknown>;

  constructor(description: string, parameters?: Record<string, unknown>) {
    if (typeof description !== 'string') {
      throw new TypeError('EndpointError description must be a string');
    }
    if (parameters !== undefined && !isPlainObject(parameters)) {
      throw new TypeError('EndpointError parameters must be a plain object');
    }
    super(description);
    this.name = 'EndpointError';
    this.description = description;
    if (parameters !== undefined) {
      this.parameters = parameters;
    }
  }
}

export class BotApiError extends Error {
  readonly code: number;
  readonly description: string;
  readonly method?: string;
  readonly parameters?: Record<string, unknown>;

  constructor(
    code: number,
    description: string,
    opts?: { method?: string; parameters?: Record<string, unknown> },
  ) {
    super(description);
    this.name = 'BotApiError';
    this.code = code;
    this.description = description;
    this.method = opts?.method;
    this.parameters = opts?.parameters;
  }
}

export class TaskError extends Error {
  readonly type: string;
  readonly description: string;
  readonly parameters?: Record<string, unknown>;

  constructor(type: string, description: string, parameters?: Record<string, unknown>) {
    super(description);
    this.name = 'TaskError';
    this.type = type;
    this.description = description;
    this.parameters = parameters;
  }
}

function uninjectedCloudSdkProxy(surface: string) {
  return new Proxy(
    {},
    {
      get(_target, prop) {
        return () => {
          throw new Error(
            `Cloud SDK "${surface}.${String(prop)}" is unavailable locally; inject a test adapter instead.`,
          );
        };
      },
    },
  );
}

export const db = uninjectedCloudSdkProxy('db');
export const api = uninjectedCloudSdkProxy('api');
export const tasks = uninjectedCloudSdkProxy('tasks');
export const cache = uninjectedCloudSdkProxy('cache');
export const kv = uninjectedCloudSdkProxy('kv');

export interface SqlExpression {
  readonly kind: 'sql';
  readonly text: string;
}

export function sql(strings: TemplateStringsArray, ...values: unknown[]): SqlExpression {
  let text = '';
  for (let i = 0; i < strings.length; i += 1) {
    text += strings[i] ?? '';
    if (i < values.length) {
      const value = values[i];
      if (value && typeof value === 'object' && 'columnName' in value) {
        text += `"${String((value as { columnName: string }).columnName)}"`;
      } else if (value && typeof value === 'object' && 'kind' in value && (value as SqlExpression).kind === 'sql') {
        text += (value as SqlExpression).text;
      } else {
        text += String(value);
      }
    }
  }
  return { kind: 'sql', text };
}

export interface ColumnDescriptor {
  readonly key: string;
  readonly columnName: string;
  readonly sqliteType: 'TEXT' | 'INTEGER' | 'REAL' | 'NUMERIC' | 'BLOB';
  readonly mode?: string;
  readonly isPrimaryKey: boolean;
  readonly autoIncrement: boolean;
  readonly isNotNull: boolean;
  readonly isUnique: boolean;
  readonly hasDefault: boolean;
  readonly defaultValue: unknown;
}

class ColumnBuilder {
  private _columnName?: string;
  private _sqliteType: ColumnDescriptor['sqliteType'];
  private _mode?: string;
  private _isPrimaryKey = false;
  private _autoIncrement = false;
  private _isNotNull = false;
  private _isUnique = false;
  private _hasDefault = false;
  private _defaultValue: unknown = undefined;

  constructor(sqliteType: ColumnDescriptor['sqliteType'], name?: string, mode?: string) {
    this._sqliteType = sqliteType;
    this._columnName = name;
    this._mode = mode;
  }

  primaryKey(opts?: { autoIncrement?: boolean }) {
    this._isPrimaryKey = true;
    this._autoIncrement = Boolean(opts?.autoIncrement);
    return this;
  }

  notNull() {
    this._isNotNull = true;
    return this;
  }

  unique() {
    this._isUnique = true;
    return this;
  }

  default(value: unknown) {
    this._hasDefault = true;
    this._defaultValue = value;
    return this;
  }

  references(): never {
    throw new Error('Foreign keys are not supported in Telegram Serverless (PRAGMA foreign_keys is off)');
  }

  build(key: string): ColumnDescriptor {
    return {
      key,
      columnName: this._columnName ?? key,
      sqliteType: this._sqliteType,
      mode: this._mode,
      isPrimaryKey: this._isPrimaryKey,
      autoIncrement: this._autoIncrement,
      isNotNull: this._isNotNull,
      isUnique: this._isUnique,
      hasDefault: this._hasDefault,
      defaultValue: this._defaultValue,
    };
  }
}

export const text = (name?: string, opts?: { mode?: string }) => new ColumnBuilder('TEXT', name, opts?.mode);
export const integer = (name?: string, opts?: { mode?: string }) => new ColumnBuilder('INTEGER', name, opts?.mode);
export const real = (name?: string) => new ColumnBuilder('REAL', name);
export const numeric = (name?: string) => new ColumnBuilder('NUMERIC', name);
export const blob = (name?: string, opts?: { mode?: string }) => new ColumnBuilder('BLOB', name, opts?.mode);
export const boolean = (name?: string) => new ColumnBuilder('INTEGER', name, 'boolean');
export const json = (name?: string) => new ColumnBuilder('TEXT', name, 'json');

export function foreignKey(): never {
  throw new Error('Foreign keys are not supported in Telegram Serverless (PRAGMA foreign_keys is off)');
}

export interface IndexDescriptor {
  readonly kind: 'index' | 'uniqueIndex' | 'unique';
  readonly name: string;
  readonly columns: string[];
  readonly whereClause?: string;
}

export interface CheckDescriptor {
  readonly kind: 'check';
  readonly name: string;
  readonly expression: string;
}

export type ExtraDescriptor = IndexDescriptor | CheckDescriptor;

class IndexBuilder {
  private _kind: IndexDescriptor['kind'];
  private _name: string;
  private _columns: string[] = [];
  private _where?: string;

  constructor(kind: IndexDescriptor['kind'], name: string) {
    this._kind = kind;
    this._name = name;
  }

  on(...cols: Array<{ columnName: string } | SqlExpression>) {
    this._columns = cols.map((c) => ('columnName' in c ? c.columnName : c.text));
    return this;
  }

  where(expr: SqlExpression) {
    this._where = expr.text;
    return this;
  }

  build(): IndexDescriptor {
    return {
      kind: this._kind,
      name: this._name,
      columns: this._columns,
      whereClause: this._where,
    };
  }
}

export const index = (name: string) => new IndexBuilder('index', name);
export const uniqueIndex = (name: string) => new IndexBuilder('uniqueIndex', name);
export const unique = (name: string) => new IndexBuilder('unique', name);
export const check = (name: string, expr: SqlExpression): CheckDescriptor => ({
  kind: 'check',
  name,
  expression: expr.text,
});

export interface TableDescriptor {
  readonly __tableName: string;
  readonly __columns: Record<string, ColumnDescriptor>;
  readonly __extras: Record<string, ExtraDescriptor>;
  readonly __strict: boolean;
  strict(): TableDescriptor;
}

export function table<TCols extends Record<string, ColumnBuilder>>(
  name: string,
  columns: TCols,
  extrasFn?: (cols: Record<string, ColumnDescriptor>) => Record<string, IndexBuilder | CheckDescriptor>,
): TableDescriptor & Record<string, ColumnDescriptor> {
  const builtCols: Record<string, ColumnDescriptor> = {};
  for (const [key, builder] of Object.entries(columns)) {
    builtCols[key] = builder.build(key);
  }

  const builtExtras: Record<string, ExtraDescriptor> = {};
  if (extrasFn) {
    const rawExtras = extrasFn(builtCols);
    for (const [key, item] of Object.entries(rawExtras)) {
      builtExtras[key] = item instanceof IndexBuilder ? item.build() : item;
    }
  }

  let isStrict = false;
  const descriptor: Record<string, unknown> = {
    ...builtCols,
    __tableName: name,
    __columns: builtCols,
    __extras: builtExtras,
    get __strict() {
      return isStrict;
    },
    strict() {
      isStrict = true;
      return descriptor;
    },
  };

  return descriptor as unknown as TableDescriptor & Record<string, ColumnDescriptor>;
}

/**
 * Compiles a TableDescriptor into standard SQLite 3 DDL statements so tests can
 * execute schema constraints directly against Node 24's built-in `node:sqlite`.
 */
export function compileTableToSqliteDdl(tbl: TableDescriptor): string[] {
  const colDefs: string[] = [];

  for (const col of Object.values(tbl.__columns)) {
    const parts = [`"${col.columnName}"`, col.sqliteType];
    if (col.isPrimaryKey) {
      parts.push('PRIMARY KEY');
      if (col.autoIncrement) parts.push('AUTOINCREMENT');
    }
    if (col.isNotNull) parts.push('NOT NULL');
    if (col.isUnique) parts.push('UNIQUE');
    if (col.hasDefault) {
      const def = col.defaultValue;
      if (def && typeof def === 'object' && 'kind' in def && (def as SqlExpression).kind === 'sql') {
        parts.push(`DEFAULT ${(def as SqlExpression).text}`);
      } else if (col.mode === 'boolean') {
        parts.push(`DEFAULT ${def ? 1 : 0}`);
      } else if (col.mode === 'json') {
        parts.push(`DEFAULT '${JSON.stringify(def).replace(/'/g, "''")}'`);
      } else if (typeof def === 'string') {
        parts.push(`DEFAULT '${def.replace(/'/g, "''")}'`);
      } else {
        parts.push(`DEFAULT ${String(def)}`);
      }
    }
    colDefs.push(parts.join(' '));
  }

  const indexStatements: string[] = [];
  for (const extra of Object.values(tbl.__extras)) {
    if (extra.kind === 'check') {
      colDefs.push(`CONSTRAINT "${extra.name}" CHECK (${extra.expression})`);
    } else if (extra.kind === 'unique') {
      const cols = extra.columns.map((c) => `"${c}"`).join(', ');
      colDefs.push(`CONSTRAINT "${extra.name}" UNIQUE (${cols})`);
    } else {
      const uniqueSql = extra.kind === 'uniqueIndex' ? 'UNIQUE ' : '';
      const cols = extra.columns.map((c) => `"${c}"`).join(', ');
      const whereSql = extra.whereClause ? ` WHERE ${extra.whereClause}` : '';
      indexStatements.push(
        `CREATE ${uniqueSql}INDEX "${extra.name}" ON "${tbl.__tableName}" (${cols})${whereSql};`,
      );
    }
  }

  const strictSuffix = tbl.__strict ? ' STRICT' : '';
  const createTable = `CREATE TABLE "${tbl.__tableName}" (\n  ${colDefs.join(',\n  ')}\n)${strictSuffix};`;
  return [createTable, ...indexStatements];
}
