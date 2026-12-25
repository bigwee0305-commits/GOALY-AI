import {
  base64UrlDecode,
  base64UrlEncode,
  hmacSha256,
  timingSafeEqualStrings,
  utf8ToBytes,
} from './crypto.js';

export const JWT_ISSUER = 'goaly-ai-api';
export const JWT_AUDIENCE = 'goaly-ai-mini-app';
export const JWT_TTL_SECONDS = 12 * 60 * 60; // 12 hours

const JWT_CLOCK_SKEW_SECONDS = 60;
const decoder = new TextDecoder();

export interface AccessTokenClaims {
  sub: string;
  tid: number;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
  jti: string;
}

export interface SignedAccessToken {
  token: string;
  expires_at: string;
  claims: AccessTokenClaims;
}

export type VerifyTokenResult =
  | { ok: true; claims: AccessTokenClaims }
  | { ok: false; code: 'INVALID_TOKEN' | 'EXPIRED_TOKEN'; message: string };

export async function signAccessToken(
  user: { id: string; telegram_id: number },
  secret: string,
  options: { nowMs?: number; ttlSeconds?: number } = {},
): Promise<SignedAccessToken> {
  if (!secret || secret.length < 16) {
    throw new Error('JWT_SECRET must be configured with at least 16 characters.');
  }

  const nowMs = options.nowMs ?? Date.now();
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + (options.ttlSeconds ?? JWT_TTL_SECONDS);
  const claims: AccessTokenClaims = {
    sub: user.id,
    tid: user.telegram_id,
    iss: JWT_ISSUER,
    aud: JWT_AUDIENCE,
    iat,
    exp,
    jti: crypto.randomUUID(),
  };

  const headerPart = base64UrlEncode(utf8ToBytes(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payloadPart = base64UrlEncode(utf8ToBytes(JSON.stringify(claims)));
  const signingInput = `${headerPart}.${payloadPart}`;
  const signature = base64UrlEncode(
    await hmacSha256(utf8ToBytes(secret), utf8ToBytes(signingInput)),
  );

  return {
    token: `${signingInput}.${signature}`,
    expires_at: new Date(exp * 1000).toISOString(),
    claims,
  };
}

export async function verifyAccessToken(
  token: string,
  secret: string,
  options: { nowMs?: number } = {},
): Promise<VerifyTokenResult> {
  if (!token || typeof token !== 'string' || !secret) {
    return { ok: false, code: 'INVALID_TOKEN', message: 'Avtorizatsiya tokeni noto‘g‘ri.' };
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    return { ok: false, code: 'INVALID_TOKEN', message: 'Token formati noto‘g‘ri.' };
  }

  const [headerPart, payloadPart, signaturePart] = parts as [string, string, string];
  const headerBytes = base64UrlDecode(headerPart);
  const payloadBytes = base64UrlDecode(payloadPart);
  if (!headerBytes || !payloadBytes || !signaturePart) {
    return { ok: false, code: 'INVALID_TOKEN', message: 'Token dekodlanmadi.' };
  }

  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(decoder.decode(headerBytes)) as Record<string, unknown>;
    payload = JSON.parse(decoder.decode(payloadBytes)) as Record<string, unknown>;
  } catch {
    return { ok: false, code: 'INVALID_TOKEN', message: 'Token JSON tarkibi noto‘g‘ri.' };
  }

  if (header.alg !== 'HS256' || header.typ !== 'JWT') {
    return { ok: false, code: 'INVALID_TOKEN', message: 'Token algoritmi qo‘llab-quvvatlanmaydi.' };
  }

  const expectedSignature = base64UrlEncode(
    await hmacSha256(utf8ToBytes(secret), utf8ToBytes(`${headerPart}.${payloadPart}`)),
  );
  const valid = await timingSafeEqualStrings(signaturePart, expectedSignature);
  if (!valid) {
    return { ok: false, code: 'INVALID_TOKEN', message: 'Token imzosi mos kelmadi.' };
  }

  const nowSeconds = Math.floor((options.nowMs ?? Date.now()) / 1000);
  const sub = typeof payload.sub === 'string' && payload.sub.trim() ? payload.sub : null;
  const tid = Number(payload.tid);
  const iat = Number(payload.iat);
  const exp = Number(payload.exp);
  const jti = typeof payload.jti === 'string' && payload.jti.trim() ? payload.jti : null;

  if (
    !sub ||
    !jti ||
    !Number.isSafeInteger(tid) ||
    tid <= 0 ||
    !Number.isInteger(iat) ||
    !Number.isInteger(exp) ||
    payload.iss !== JWT_ISSUER ||
    payload.aud !== JWT_AUDIENCE
  ) {
    return { ok: false, code: 'INVALID_TOKEN', message: 'Token ma’lumotlari yaroqsiz.' };
  }

  if (iat > nowSeconds + JWT_CLOCK_SKEW_SECONDS) {
    return { ok: false, code: 'INVALID_TOKEN', message: 'Token vaqti noto‘g‘ri.' };
  }

  if (exp <= nowSeconds) {
    return { ok: false, code: 'EXPIRED_TOKEN', message: 'Sessiya muddati tugagan. Qayta kiring.' };
  }

  return {
    ok: true,
    claims: {
      sub,
      tid,
      iss: JWT_ISSUER,
      aud: JWT_AUDIENCE,
      iat,
      exp,
      jti,
    },
  };
}
