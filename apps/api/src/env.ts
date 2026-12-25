import type { UserPublic } from '@goaly/shared';
import type { AccessTokenClaims } from './auth/jwt.js';
import type { D1Database } from './db/d1.js';

export interface AppBindings {
  APP_ENV?: string;
  CORS_ORIGIN?: string;
  MINI_APP_URL?: string;
  DB?: D1Database;
  DATABASE_URL?: string;
  /** Cloudflare Worker Secrets (set via `wrangler secret put`) */
  BOT_TOKEN?: string;
  JWT_SECRET?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  /** Optional test-only fetch injection */
  TELEGRAM_FETCH?: typeof fetch;
}

export interface AppVariables {
  authUser: UserPublic;
  authClaims: AccessTokenClaims;
}

export interface AppEnv {
  Bindings: AppBindings;
  Variables: AppVariables;
}
