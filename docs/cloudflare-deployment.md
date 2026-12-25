# GOALY AI — Cloudflare Workers + D1 + Telegram Production Deploy Qo‘llanmasi

Ushbu qo‘llanma GOALY AI backendini (**Cloudflare Workers + D1 SQLite + Cron Eslatmalar + Telegram Bot Webhook**) va frontendini (**Cloudflare Pages — `https://goaly-ai.pages.dev`**) production muhitiga 5–10 daqiqada ulash uchun yozilgan.

> **Xavfsizlik eslatmasi (MUHIM):**
> Agar Telegram bot tokeningiz avval chat, terminal logi yoki boshqa ochiq joyda ko‘ringan bo‘lsa, deploydan **oldin** `@BotFather` orqali `/revoke` buyrug‘i bilan tokenni yangilang. Hech qachon `BOT_TOKEN`, `JWT_SECRET` yoki `TELEGRAM_WEBHOOK_SECRET` qiymatlarini Git’ga yoki `VITE_*` o‘zgaruvchilariga yozmang.

---

## Arxitektura (Production)

```text
Telegram User
   ├── Bot Chat ───────────▶ POST https://goaly-api.<subdomain>.workers.dev/api/v1/telegram/webhook
   │                               (X-Telegram-Bot-Api-Secret-Token tekshiruvi)
   └── Telegram Mini App ──▶ Cloudflare Pages (https://goaly-ai.pages.dev)
                                   │
                                   │ POST /api/v1/auth/telegram (initData -> 12h HS256 JWT)
                                   │ GET/POST/PATCH/DELETE /api/v1/* (Authorization: Bearer <jwt>)
                                   ▼
                             Cloudflare Worker (apps/api — Hono)
                                   ├── Cloudflare D1 (SQLite: users, goals, milestones, tasks, check_ins, reminder_deliveries)
                                   └── Cron Trigger (*/15 * * * *) -> AT-MOST-ONCE kunlik va haftalik eslatmalar
```

---

## 1-qadam: Cloudflare CLI ga kirish

PowerShell’da loyiha papkasiga o‘ting va Cloudflare hisobingizga kiring:

```powershell
cd d:\LAB\GOALY-AI\apps\api
npx.cmd wrangler login
npx.cmd wrangler whoami
```

---

## 2-qadam: Cloudflare D1 ma’lumotlar bazasini yaratish va migratsiya qilish

1. Yangi D1 bazasini yarating:

```powershell
npx.cmd wrangler d1 create goaly-ai
```

2. Chiqishda ko‘rsatilgan `database_id` (UUID) qiymatini nusxalang va `apps/api/wrangler.toml` faylidagi `[[d1_databases]]` blokini yangilang:

```toml
[[d1_databases]]
binding = "DB"
database_name = "goaly-ai"
database_id = "<SIZNING-HAQIQIY-D1-DATABASE-ID>"
migrations_dir = "migrations/d1"
```

3. D1 jadval migratsiyasini remote (production) bazaga qo‘llang:

```powershell
npx.cmd wrangler d1 migrations apply goaly-ai --remote
```

*(Ixtiyoriy lokal tekshiruv uchun: `npx.cmd wrangler d1 migrations apply goaly-ai --local`)*

---

## 3-qadam: Kuchli secret kalitlarni yaratish va Worker’ga yuklash

PowerShell’da `JWT_SECRET` va `TELEGRAM_WEBHOOK_SECRET` uchun kriptografik tasodifiy qiymatlar generatsiya qiling (ularda faqat URL-safe belgilar bo‘ladi):

```powershell
# 1) JWT_SECRET (48 bayt -> 64 belgi base64url)
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"

# 2) TELEGRAM_WEBHOOK_SECRET (32 bayt -> Telegram talabiga mos A-Za-z0-9_-)
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Endi har bir maxfiy o‘zgaruvchini Cloudflare Worker Secrets sifatida saqlang (`apps/api` papkasida):

```powershell
npx.cmd wrangler secret put BOT_TOKEN
npx.cmd wrangler secret put JWT_SECRET
npx.cmd wrangler secret put TELEGRAM_WEBHOOK_SECRET
```

> **CORS va Mini App manzili (`apps/api/wrangler.toml`):**
> Production muhitida `apps/api/wrangler.toml` ichidagi `[vars]` bo‘limini tekshiring:
> ```toml
> [vars]
> APP_ENV = "production"
> MINI_APP_URL = "https://goaly-ai.pages.dev"
> CORS_ORIGIN = "https://goaly-ai.pages.dev"
> ```
> Bir nechta domain (masalan preview va production) kerak bo‘lsa, vergul bilan ajratish mumkin:
> `CORS_ORIGIN = "https://goaly-ai.pages.dev,http://localhost:5173"`

---

## 4-qadam: Cloudflare Worker’ni deploy qilish

`apps/api` papkasidan Worker’ni joylashtiring:

```powershell
npx.cmd wrangler deploy
```

Muvaffaqiyatli yakunlangach, Cloudflare sizga Worker manzilini qaytaradi, masalan:
`https://goaly-api.<your-subdomain>.workers.dev`

Health endpointni tekshiring:

```powershell
Invoke-RestMethod "https://goaly-api.<your-subdomain>.workers.dev/api/v1/health"
```

Kutiladigan javob: `{ "ok": true, "data": { "status": "ok", "service": "GOALY AI", ... } }`.

---

## 5-qadam: Telegram Bot Webhook, buyruqlar va Mini App tugmasini ulash

Loyiha ildizida tayyor xavfsiz skript mavjud: `tools/setup-cloudflare-bot.mjs` (`npm.cmd run bot:webhook`).
Bu skript:
1. `setWebhook` (`url = <WORKER_URL>/api/v1/telegram/webhook`, `secret_token = TELEGRAM_WEBHOOK_SECRET`, `allowed_updates = ["message", "callback_query"]`)
2. `setMyCommands` (7 ta o‘zbekcha buyruq: `/start`, `/app`, `/today`, `/goals`, `/stats`, `/settings`, `/help`)
3. `setChatMenuButton` (`GOALY AI` Mini App tugmasi -> `https://goaly-ai.pages.dev`)
4. `getWebhookInfo` orqali yakuniy tasdiqlashni bajaradi.

```powershell
cd d:\LAB\GOALY-AI
$env:BOT_TOKEN = "<YANGI-BOT-TOKEN>"
$env:WORKER_URL = "https://goaly-api.<your-subdomain>.workers.dev"
$env:TELEGRAM_WEBHOOK_SECRET = "<3-QADAMDAGI-WEBHOOK-SECRET>"
$env:MINI_APP_URL = "https://goaly-ai.pages.dev"

# Avval tekshirish (tarmoqqa so‘rov yubormaydi):
npm.cmd run bot:webhook -- --dry-run

# Haqiqiy ulash:
npm.cmd run bot:webhook
```

Ulangandan so‘ng Telegramda botingizga `/start`, `/today`, `/goals`, `/stats`, `/settings` yuborib tekshiring.

---

## 6-qadam: Cloudflare Pages’ni real backend’ga ulash

Cloudflare Dashboard → **Workers & Pages** → **`goaly-ai`** loyihasi → **Settings** → **Environment variables** bo‘limiga kiring:

### Production (Haqiqiy Telegram Mini App + Worker API)
- `VITE_GOALY_API_MODE` = `http`
- `VITE_API_BASE_URL` = `https://goaly-api.<your-subdomain>.workers.dev`

### Preview / Showcase Demo (ixtiyoriy — brauzerda Telegram’siz ko‘rish uchun)
- `VITE_GOALY_API_MODE` = `demo`

Saqlang va Cloudflare Pages’da **Retry deployment** (yoki yangi commit push) qiling.

---

## 7-qadam: Ishlashini tekshirish (Checklist)

1. **Bot tekshiruvi:** Telegramda `/start` yuboring → salomlashuv + **GOALY AI Mini App** tugmasi chiqishi kerak.
2. **Mini App autentifikatsiyasi:** Bot ichidan Mini App’ni oching → frontend avtomatik `Telegram.WebApp.initData` ni `POST /api/v1/auth/telegram` ga yuborib, 12 soatlik JWT oladi va sizning real profilingizni yuklaydi.
3. **CRUD + Check-in:** Yangi maqsad yarating (masalan, 30 kunlik kitob o‘qish) → avtomatik bosqich va kunlik vazifalar yaratilishini tekshiring → bugungi vazifani qayd eting → `/today` va `/goals` buyruqlari botda ham aynan shu D1 ma’lumotlarini ko‘rsatishini tasdiqlang.
4. **Cron eslatmalar:** Worker `*/15 * * * *` cron bilan avtomatik ishlaydi. Cloudflare Dashboard → Worker → **Logs / Observability** bo‘limidan real-time loglarni kuzatishingiz mumkin.

---

## Muammolarni bartaraf etish (Troubleshooting)

- **`503 SERVICE_UNAVAILABLE` (`/auth/telegram` yoki `/telegram/webhook`):** `BOT_TOKEN`, `JWT_SECRET` yoki `TELEGRAM_WEBHOOK_SECRET` secretlaridan biri Worker’da kiritilmagan yoki `DB` binding ulanmagan.
- **`401 UNAUTHORIZED` / `AUTH_EXPIRED`:** Mini App Telegram tashqarisida oddiy brauzerda `http` rejimida ochilgan bo‘lsa `initData` bo‘lmaydi; oddiy brauzerda ko‘rish uchun `VITE_GOALY_API_MODE=demo` dan foydalaning.
- **CORS xatoligi:** `apps/api/wrangler.toml` dagi `CORS_ORIGIN` qiymati Cloudflare Pages URL manzilingiz (`https://goaly-ai.pages.dev`) bilan oxirgi `/` belgisiz aniq mos kelishini tekshiring.
- **Bot javob bermayapti:** `getWebhookInfo` da `last_error_message` ni tekshiring va `TELEGRAM_WEBHOOK_SECRET` qiymati Worker’dagi secret bilan bir xil ekaniga ishonch hosil qiling.
