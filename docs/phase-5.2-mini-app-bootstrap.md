# Phase 5.2 — Mini App bootstrap and session

## Architecture

`session/bootstrap.ts` is a framework-independent session controller. It uses the configured Phase 5.1 API mode, checks Telegram runtime availability in Telegram mode, calls `ready()` when that optional method exists, reads optional presentation values defensively, and loads the profile through the existing typed API client. It does not use client-side Telegram user data for authorization or store credentials.

`SessionProvider` exposes the controller through `useSyncExternalStore`. Bootstrap calls are deduplicated while a request is in flight, including React StrictMode's repeated effect setup. A request generation check ignores results from superseded retries; unsubscribed components receive no later store notifications.

## Session states

- `initializing`: checking the selected runtime and loading the profile.
- `ready`: profile loaded successfully.
- `unavailable`: Telegram mode is selected but the Mini App Serverless surface is missing.
- `error`: profile loading or initialization failed; retry starts a new attempt.

The state includes the selected mode, profile when ready, normalized error where applicable, and a defensive snapshot of optional Telegram theme and viewport values.

## Mode behavior

The Phase 5.1 `VITE_GOALY_API_MODE` setting remains in effect. Local development defaults to `mock`; production defaults to `telegram` and rejects mock mode. Mock bootstrap loads the synthetic profile through the API client. Telegram bootstrap requires `Telegram.WebApp.Serverless.call`, invokes `Telegram.WebApp.ready()` if present, then loads the profile through that same client. A missing Telegram surface never switches modes.

## Confirmed local SDK documentation

The installed `@tgcloud/cli` docs identify the official `telegram-web-app.js` and document `Telegram.WebApp.Serverless.call(name, input, callback)`. Backend identity is based on platform-verified `ctx.initData.user`; the frontend does not send init data manually.

The installed local docs do **not** specify the official script URL or a script loading method. They also do not document `ready()`, `expand()`, theme parameter, or viewport properties. No script URL was added, and `expand()` is not called. `ready()` is called only when the runtime provides it; optional theme and viewport values are read defensively, but their availability and shape remain unverified against the locally installed docs.

## Configuration and development

Use `VITE_GOALY_API_MODE=mock` for local browser development. Use `VITE_GOALY_API_MODE=telegram` for Telegram mode; production already defaults to it. No auth token or user ID is placed in Vite configuration. The UI marks mock mode as development-only.

## Remaining production verification

- The app's `index.html` does not load `telegram-web-app.js`, and local package docs do not provide its URL/loading instructions. Production must ensure the Telegram runtime supplies the SDK global before bootstrap.
- `Telegram.WebApp.Serverless` is checked separately from the base Web App object. Its availability in a deployed Mini App still requires platform verification.
- `ready()` is optional and called if present, but it is not covered by the installed package docs. No call to `expand()` is made.
- Theme and viewport fields are optional and guarded; their exact runtime guarantees are unconfirmed.
- Automated tests use synthetic SDK objects and do not replace an in-Telegram smoke check.
