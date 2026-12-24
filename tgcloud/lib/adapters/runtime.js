import { nowUtcIso } from '../validation.js';

/**
 * Vaqt va UUID v4 generator adapterlari (`tgcloud/lib/adapters/runtime.js`).
 *
 * ESLATMA (cloud smoke-test zarur): `globalThis.crypto.randomUUID()` standart V8/Web Crypto API
 * bo'lsa-da, Telegram Serverless isolate muhitida mavjudligi waitlist ochilgach tasdiqlanishi kerak.
 */

function uuidFromRandomBytes(bytes) {
  const b = new Uint8Array(bytes);
  b[6] = (b[6] & 0x0f) | 0x40; // RFC 4122 v4
  b[8] = (b[8] & 0x3f) | 0x80; // RFC 4122 variant 10xx
  const hex = [];
  for (let i = 0; i < 16; i += 1) {
    hex.push(b[i].toString(16).padStart(2, '0'));
  }
  return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}`;
}

export function generateUuidV4() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    return uuidFromRandomBytes(bytes);
  }
  throw new Error('Cryptographic random UUID generator is unavailable in this runtime');
}

export function createClockAdapter(nowFn = () => new Date()) {
  return {
    now() {
      const value = nowFn();
      if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
        throw new TypeError('Clock now() haqiqiy Date qaytarishi kerak');
      }
      return value;
    },
    nowUtcIso() {
      return nowUtcIso(this.now());
    },
    nowUnixSeconds() {
      return Math.floor(this.now().getTime() / 1000);
    },
  };
}

export function createIdGenerator(nextUuidFn = generateUuidV4) {
  return {
    nextUuid() {
      return nextUuidFn();
    },
  };
}
