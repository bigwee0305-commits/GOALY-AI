export function decodeBoolean(value: unknown): boolean {
  return value === true || value === 1 || value === '1';
}

export function encodeBoolean(value: boolean): 0 | 1 {
  return value ? 1 : 0;
}

export function decodeJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== 'string') return (value as T | null) ?? fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function encodeJson(value: unknown): string {
  return JSON.stringify(value);
}

export function decodeNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
