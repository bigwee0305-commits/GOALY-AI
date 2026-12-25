# Public demo mode

GOALY AI supports a static public demo that displays synthetic data through the existing in-memory mock adapter.

## Enable it explicitly

Set this build-time environment variable only for the public demo frontend deployment:

```text
VITE_GOALY_API_MODE=demo
```

The variable is not a secret. Never put bot tokens, API keys, or authentication material in any `VITE_` variable; Vite exposes those values in the browser bundle.

Production builds default to `telegram` when `VITE_GOALY_API_MODE` is unset. `demo` must be explicitly selected. `mock` remains intended for local development and is rejected for production builds. Keep public demo and Telegram production build configuration separate.

## Isolation and visible labeling

Demo mode constructs the mock adapter directly. It does not read Telegram user identity, initialize the Telegram Serverless endpoint transport, or make backend/network requests. Profile, goals, tasks, statistics, and settings are synthetic fixtures; UI surfaces label demo data, and mock mutations live only in memory. A Telegram adapter failure never switches to demo.

Because Vite variables are embedded at build time, changing deployment settings requires a new frontend build. Verify the built demo visibly identifies itself and that it still has no backend connectivity before sharing its URL.

## Limitations

- Demo content is not user data and is not persisted.
- This mode does not provide Telegram authentication or verify Telegram Serverless access.
- The frontend bundle is public. Demo mode must not include secrets or production data.
- A separate demo deployment/environment is recommended so the production Telegram build remains configured independently.
