import type { UserPublic } from '@goaly/shared';
import type { AccessTokenClaims } from './auth/jwt.js';
import type { D1Database } from './db/d1.js';

export interface AppBindings {
  APP_ENV?: string;
  CORS_ORIGIN?: string;
  MINI_APP_URL?: string;
  BOT_USERNAME?: string;
  ADMIN_TELEGRAM_IDS?: string;
  SUPPORT_USERNAME?: string;
  DB?: D1Database;
  DATABASE_URL?: string;
  /** Cloudflare Worker Secrets (set via `wrangler secret put`) */
  BOT_TOKEN?: string;
  JWT_SECRET?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  /** Optional test-only fetch injections */
  TELEGRAM_FETCH?: typeof fetch;
  GEMINI_FETCH?: typeof fetch;
}

export interface AppVariables {
  authUser: UserPublic;
  authClaims: AccessTokenClaims;
}

export interface AppEnv {
  Bindings: AppBindings;
  Variables: AppVariables;
}
