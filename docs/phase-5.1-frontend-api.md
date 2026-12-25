# Phase 5.1 — Frontend API foundation

## Architecture

UI code calls the endpoint functions exported from `apps/web/src/api/index.ts`. Those functions use the typed endpoint transport and centralized endpoint-name map. The Telegram adapter wraps the documented callback API in a Promise; it does not use `fetch` or send init data. The mock adapter returns in-memory synthetic fixtures for local development.

The current typed read calls are `getProfile`, `listGoals`, `getTodayTasks`, and `getStats`. Their result shapes reflect the service return values. `ApiResponse<T>` is not used as an endpoint wrapper.

## Adapter selection

`VITE_GOALY_API_MODE` accepts `mock`, `demo`, or `telegram`.

- Vite development defaults to `mock`.
- Production builds default to `telegram`. They reject `mock`; the separately named `demo` mode must be explicitly configured.
- `demo` and `mock` both select the in-memory mock adapter. `demo` exists for an explicitly configured public synthetic-data build.
- `telegram` mode fails with a platform error when the Telegram Serverless SDK is unavailable. It never falls back to mock data.

No secrets or authentication values belong in Vite environment variables.

## Local mock mode

Set `VITE_GOALY_API_MODE=mock` in a local Vite environment file (for example `.env.local`), then start the normal web dev server with `npm run dev:web`. The mock adapter makes no network requests and returns clearly synthetic profile, goals, today-task, and stats data. Its optional `failEndpoint` setting can simulate a predictable endpoint error in tests.

## Explicit public demo mode

For a separate public demo deployment, set the build-time variable `VITE_GOALY_API_MODE=demo` explicitly in that deployment's frontend build environment. Production builds with no mode still select Telegram; demo is never the production default. The demo mode directly constructs the existing mock adapter and does not inspect Telegram SDK identity or call the Telegram adapter. The UI labels demo content as synthetic, and mock changes are in-memory only. Keep demo deployment configuration separate from the Telegram production deployment. This is a frontend-only demo and does not verify cloud integration.

## Production Telegram mode

The Telegram adapter calls `Telegram.WebApp.Serverless.call(name, input, callback)`. The official SDK/runtime is responsible for sending Mini App init data; frontend requests contain no user ID or auth token. The platform validates that data and provides the user to backend endpoint context.

## Limitations

- The repository and installed CLI docs do not establish a local HTTP emulator; the existing Vite `/api` proxy is not used by this adapter.
- The repository's `index.html` does not currently load `telegram-web-app.js`. Production integration requires the Telegram-provided SDK global to be present; script loading and exact runtime availability remain unverified.
- The documented call is callback-based. This adapter relies only on that callback contract. Callback errors do not document an HTTP status field, so normalized errors do not invent one.
- The endpoint result types describe TypeScript contracts and are not runtime response validators.
