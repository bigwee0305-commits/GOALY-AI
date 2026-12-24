# GOALY AI — MVP release readiness audit

Audit scope: repository and local project documentation on branch `feat/telegram-serverless-migration`. This is a source/configuration review. It is **not** a hosted deployment, penetration test, Telegram runtime test, or database backup test. Findings below distinguish repository evidence from cloud behavior that remains unverified.

## Release decision

**Not ready for a public MVP release.** The main blocker is pending Telegram Serverless access: the Mini App's production adapter, platform identity context, endpoint deployment, hosted SQLite schema, static hosting, and scheduled reminder tasks have not been verified in a real staging app. Keep the current app in local mock/demo use until the staging checklist below passes.

## Severity-ranked findings

### Blocker — Telegram Serverless staging access and smoke test pending

The web app's production mode expects `Telegram.WebApp.Serverless.call`. The checked-in HTML does not load the standard Telegram Web App SDK, and the locally installed package documentation reviewed for Phase 5.2 did not specify an official loading URL/method. The code checks for the Serverless object and reports it unavailable; it does not fall back to mock. Whether the hosted platform injects both required SDK surfaces is unverified.

No actual Telegram platform request, hosted endpoint, Mini App launch, bot association, static asset serving, or scheduled task has been tested. Do not represent cloud integration as verified based on local tests.

### High — Database and deployment tracks must not be conflated

`tgcloud/schema.js` is the SQLite schema used by the current endpoint/task source. `apps/api/src/db/schema.ts` and `apps/api/drizzle/` are a separate PostgreSQL/Neon scaffold; `apps/api` currently exposes health endpoints rather than the Phase 5 Mini App API. The PostgreSQL user schema also does not contain the weekly-summary settings present in the SQLite schema. This is a documented divergence between separate tracks, not evidence of a broken current `tgcloud` schema. Do not run the Hono/PostgreSQL migrations against the Telegram Serverless database or treat them as its migration history.

### High — Backup, restore, and account erasure are not established

No repository backup/export/restore runbook or end-user account deletion endpoint was found. Goal deletion is a soft archive; related tasks are archived while check-in history is retained. Provider backup retention and restore procedures are not established by this repository review. Before storing real user data, choose and verify a backup/restore owner and retention policy, and decide how account erasure and retained history should work.

### Medium — Reminder delivery is at-most-once

The task definitions and reminder service implement deduplicated, at-most-once processing. Explicit Telegram rate-limit responses can be retried; ambiguous timeout/network/server outcomes are not resent to avoid duplicate messages. A worker crash or ambiguous delivery can therefore lose a reminder. Hosted scheduler frequency, task queue behavior, and delivery outcomes remain unverified.

### Medium — Local SDK declarations do not prove hosted contract behavior

The SDK adapter follows the documented callback shape and normalizes errors without assuming HTTP status fields. Automated tests use synthetic SDK objects. Callback behavior, `ctx.initData.user`, and platform validation need a real Telegram staging verification.

### Low — Example configuration needs context

`apps/web/.env.example` selects the no-network mock adapter. `apps/api/.dev.vars.example` contains commented future Hono API placeholders; those are not current `tgcloud` runtime configuration. The README now calls out this distinction. There is no evidence in the two tracked example files of real credentials. A filename-based tracked-file check found no checked-in `.env`, `.dev.vars`, secret, credential, or private-key files beyond the two examples; this is not a comprehensive secret-history audit and does not inspect local ignored files.

## Configuration and credentials

| Use | Configuration | Current status |
| --- | --- | --- |
| Local web development | `VITE_GOALY_API_MODE=mock` | Checked-in example; deterministic in-memory fixtures, no network. |
| Production web adapter | `VITE_GOALY_API_MODE=telegram` or production default | Requires the Telegram Serverless SDK surface in Telegram. Never put credentials or user IDs in `VITE_` variables. |
| Telegram CLI access | Local CLI credential or `TGCLOUD_TOKEN` for CI | Required by CLI operations according to installed CLI source/docs. No credential value was read. Keep it in the approved secret store, not Git. |
| `apps/api` local scaffold | `APP_ENV`, `CORS_ORIGIN`; commented `DATABASE_URL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `JWT_SECRET` | Hono/Neon scaffold only; not the active Mini App API runtime. |
| `tgcloud` runtime secrets | No application token requirement was established from the reviewed endpoint/runtime source | Platform-managed credential/runtime behavior still requires staging confirmation. Do not infer that Hono placeholders are needed here. |

## Security and data review

- **Identity trust:** `tgcloud/lib/services/auth-service.js` resolves the user from server-provided `ctx.initData.user`, sanitizes the profile values, and maps to the canonical database user. Endpoint handlers pass this authenticated user to services. Frontend calls do not send a user ID or init data. The actual platform validation guarantee must still be confirmed in staging.
- **Ownership and validation:** endpoint input is constrained to a plain JSON object; endpoint schemas/services validate request data. Repository/service operations scope goal, task, milestone, check-in, stats, and profile operations by the server-derived user. Check-in parent ownership and active state are checked in the insert statement; idempotency is scoped to the user and key, with conflicting key reuse rejected.
- **Error exposure:** the frontend maps endpoint failures into a normalized error and does not expose stack traces. Telegram callback errors do not have a documented HTTP status in the local contract; the client does not invent one. Runtime logging behavior and platform-side redaction are not independently verified here.
- **Duplicate processing:** check-in creation has a database idempotency key. Reminder enqueue/claim uses dedupe keys and conditional state transitions. Delivery is at-most-once, with the loss tradeoff described above. These guarantees are source-level findings and still need hosted concurrency/scheduler checks.
- **Schema/migrations:** current Mini App data schema is SQLite in `tgcloud/schema.js`; cloud migration parser/DDL compatibility has not been verified. The separate PostgreSQL Drizzle journal contains `0000` and `0001` and its tests check migration/schema structure. Those tests do not prove the hosted SQLite schema is deployed or backed up.
- **Deletion:** goal deletion archives the goal and its tasks; check-in history is retained. No profile/account hard-delete flow was found. Confirm retention and user deletion policy before public launch.
- **Backups:** no application export or repository-managed backup/restore procedure was found. Cloud-provider backup features and restore time objectives were not checked.

## Local development and verification

Prerequisites documented by the root package: Node.js `>=20`, npm `>=10`, and installed workspace dependencies.

```powershell
npm.cmd run dev:web
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
```

Use `VITE_GOALY_API_MODE=mock` in local Vite configuration. The mock adapter is explicit, in-memory, and does not call a backend. `npm.cmd run dev:api` starts the separate health-only Hono scaffold; it is not a local Telegram endpoint emulator. No official local Serverless emulator or HTTP endpoint proxy was established by the reviewed docs.

The root `build` runs shared, web, and API workspace builds. The API workspace build uses Wrangler `deploy --dry-run` as a local bundle validation; it is not a deployment. Do not run cloud CLI commands as part of local verification.

PostgreSQL integration tests are conditional on `TEST_DATABASE_URL`. They can connect to and write to the configured test database, then delete their created test users. Run them only against an explicitly disposable test database. The local audit test run should leave this variable unset so no external database is contacted.

## Staging smoke-test checklist

Perform only after Telegram Serverless access and a dedicated staging bot/app/database are available. Use synthetic staging data and the approved secret store; do not paste secrets into the frontend or logs.

1. Confirm the staging bot is linked to the intended Serverless project and the Mini App origin/URL is the expected HTTPS origin.
2. Build and serve `apps/web/dist` through the configured platform static hosting. Verify deep links/SPA fallback, asset paths, and security headers.
3. Open the Mini App from Telegram on supported mobile clients. Verify the standard Web App SDK and `Telegram.WebApp.Serverless` are both present before session bootstrap. Confirm `ready()` behavior; record actual theme/viewport availability without relying on optional fields.
4. Call `getProfile` and verify the server receives a platform-validated `ctx.initData.user`. Confirm no user ID/auth token is included in frontend endpoint payloads and that a normal browser cannot impersonate a Telegram user.
5. Exercise goal, task, check-in, statistics, and supported profile preference flows with the staging account. Confirm ownership isolation using a second staging user and confirm normalized errors do not disclose stack traces or credentials.
6. Verify duplicate check-in submissions replay safely and conflicting idempotency-key reuse is rejected. Do not infer this from UI button disabling alone.
7. Verify reminder dispatcher cadence, queue continuation, dedupe, rate-limit handling, and the ambiguous-delivery policy. Confirm the accepted at-most-once loss tradeoff is operationally acceptable.
8. Verify schema deployment against the hosted SQLite runtime using the platform's approved staging workflow. Inspect migration result and app behavior before considering production. Never use the separate `apps/api` PostgreSQL migrations for this.
9. Test staging backup and restore using the provider's supported workflow. Confirm retention, recovery owner, and recovery point/time objectives.
10. Record results, platform/runtime versions, and unresolved defects. Production release remains blocked until required checks pass and access/operational ownership is approved.

## Exact remaining release steps

1. Obtain Telegram Serverless staging access and identify the supported SDK loading/injection contract.
2. Provision a non-production bot, Mini App origin, isolated database, and approved CLI credential; keep credentials outside the repository and client bundle.
3. Complete the staging checklist, especially validated init data, endpoint deployment, hosted schema migration, static hosting, and scheduled reminders.
4. Establish backup/restore, data retention, and account deletion policy and verify them in staging.
5. Review staging results and decide explicitly whether the remaining risks are acceptable before any production deployment.

This audit made documentation changes only. No cloud command, migration, deployment, Telegram API call, or secret-value inspection was performed.
