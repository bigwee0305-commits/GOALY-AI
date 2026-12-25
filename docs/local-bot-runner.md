# Local Telegram Bot API runner

This development-only runner receives real Telegram updates through Bot API long polling and reuses the GOALY message and callback handlers. It is separate from the Telegram Serverless runtime; it does not start automatically and is not used by deployment commands.

## Prerequisites

- Node.js 24 (the runner uses built-in `fetch` and `node:sqlite`).
- A bot token obtained by the developer from BotFather and stored only in the local shell environment as `GOALY_LOCAL_BOT_TOKEN`. Do not put it in source, `.env` examples, Vite variables, or logs.
- The bot must not have an active webhook. Telegram rejects `getUpdates` with HTTP/API error 409 when a webhook is active. The runner stops with a clear conflict message and **never calls `deleteWebhook`**. Resolve bot delivery ownership outside this runner; do not run polling and Serverless webhook delivery for the same bot at once.
- Optional `MINI_APP_URL`: a publicly reachable HTTPS Mini App URL. Local validation checks URL syntax, HTTPS, and absence of embedded credentials; public reachability must be confirmed by the operator. When absent, `/app` tells the user that the URL is not configured and no Web App button is attached.

## Start locally (PowerShell)

Set the environment variable in your own terminal without placing the value in project files. Replace the placeholder locally; do not paste the token into shared logs or chat.

```powershell
$env:GOALY_LOCAL_BOT_TOKEN = '<BotFather token stored locally>'
$env:MINI_APP_URL = 'https://your-public-mini-app.example/' # optional
npm.cmd run bot:local
```

Stop with `Ctrl+C`. The persistent SQLite file defaults to `.local/goaly-bot.sqlite`, which is ignored by Git. To choose a different local file, set `GOALY_LOCAL_DB_PATH` before starting.

The runner makes Bot API `getUpdates`, `sendMessage`, and `answerCallbackQuery` requests only after the developer explicitly starts it. It never configures or removes a webhook. It requests only message and callback updates; scheduled reminder tasks are not run locally. Polling errors retry with bounded backoff; an update handler failure leaves that update offset unadvanced so Telegram may deliver it again. Consequently, a reply may be duplicated if the reply succeeded but local processing failed before the offset was saved.

## Local-only checks

These tests use mocked fetch and temporary SQLite files; they do not contact Telegram:

```powershell
npm.cmd exec -- vitest run --config tests/tgcloud/vitest.config.ts tests/tgcloud/local-runner.test.ts
npm.cmd run test:tgcloud
```

The Mini App URL button is only a launch link. Hosting the existing Mini App at a public HTTPS URL does not provide Telegram Serverless endpoints or authenticated production API access. Use `VITE_GOALY_API_MODE=mock` for local browser development. For a public synthetic-data demo, build a separate frontend deployment with the explicit setting `VITE_GOALY_API_MODE=demo`; do not use production `mock` mode. Telegram production uses `VITE_GOALY_API_MODE=telegram` (the production default when unset). Demo fixtures are not authenticated or synced production data.

The local SQLite schema is a development database and is initialized from the runner's local schema definition. It is not the hosted Telegram Serverless schema, and data is not synchronized between them. Do not point this runner at a production database.
