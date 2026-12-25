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
