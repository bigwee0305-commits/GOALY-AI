import { EndpointError } from 'sdk';
import { createValidationError } from './errors.js';
import { GoalyEndpointError } from './errors-core.js';
import { createServices } from './services/index.js';

/**
 * Telegram Serverless entrypoint runtime wrapper (`tgcloud/lib/entrypoint-runtime.js`).
 *
 * Muhim xususiyatlar:
 * - Servislar har bir chaqiruvda (lazy) yaratiladi — modul import paytida cloud SDK
 *   chaqirilmaydi va `tasks.enqueue` per-run hisoblagichi har chaqiruvda toza boshlanadi.
 * - Mini App endpointlarda autentifikatsiya FAQAT Telegram tasdiqlagan `ctx.initData.user`
 *   orqali bajariladi; client yuborgan `user_id` / `telegram_id` ga hech qachon ishonilmaydi.
 */

function isPlainObject(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function createEndpointRunner(handlerFn, adapterOverrides) {
  return async function endpointEntrypoint(rawInput = {}, ctx = {}) {
    const input = rawInput === undefined ? {} : rawInput;
    if (!isPlainObject(input)) {
      throw createValidationError('So‘rov tanasi JSON obyekt bo‘lishi kerak');
    }

    try {
      const services = createServices(adapterOverrides);
      const user = await services.auth.resolveMiniAppUser(ctx);
      return await handlerFn({ input, user, services, ctx });
    } catch (error) {
      if (error instanceof GoalyEndpointError) {
        throw new EndpointError(error.message, error.parameters);
      }
      throw error;
    }
  };
}

export function createTaskRunner(handlerFn, adapterOverrides) {
  return async function taskEntrypoint(rawInput = {}, ctx = {}) {
    const input = rawInput === undefined ? {} : rawInput;
    if (!isPlainObject(input)) {
      throw new TypeError('Task input JSON obyekt bo‘lishi kerak');
    }
    const services = createServices(adapterOverrides);
    return handlerFn({ input, ctx, services });
  };
}
