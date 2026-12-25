# GOALY AI

GOALY AI — Telegram Bot va Telegram Mini App orqali shaxsiy maqsadlarni yaratish, deterministik rejalashtirish, kunlik check-in va avtomatik eslatmalar bilan kuzatish platformasi.

## Loyiha tuzilmasi (Monorepo)

```text
GOALY-AI/
├── apps/
│   ├── web/        # Telegram Mini App (React + Vite + TypeScript + Tailwind CSS, Dark/Light UI)
│   └── api/        # Production backend (Cloudflare Workers + Hono + D1 SQLite + Bot Webhook + Cron)
├── tgcloud/        # Telegram Serverless muqobil runtime modullari (waitlist ochilganda foydalanish uchun)
├── packages/
│   └── shared/     # Frontend va Backend o‘rtasida umumiy Zod sxemalari, TypeScript tiplari va konstantalar
├── tools/
│   ├── local-bot/  # Lokal long-polling Telegram bot runner (Node.js 24)
│   └── setup-cloudflare-bot.mjs  # Telegram webhook, buyruqlar va Mini App menyusini ulash skripti
└── docs/           # Arxitektura, Cloudflare deploy va texnik hujjatlar
```

## Asosiy imkoniyatlar

- **Mini App Frontend (`apps/web`):** Modern Gradient Dark/Light dizayn, 5 asosiy ekran (Bosh sahifa, Maqsadlar, Vazifalar, Statistika, Profil/Sozlamalar), 4 ta API rejimi (`mock`, `demo`, `http`, `telegram`).
- **Cloudflare Workers + D1 Backend (`apps/api`):**
  - Rasmiy Telegram Mini App `initData` HMAC-SHA256 tekshiruvi va 12 soatlik HS256 JWT sessiya (`POST /api/v1/auth/telegram`).
  - To‘liq CRUD va deterministik planning engine: `profile`, `goals`, `milestones`, `tasks`, `check-ins` (idempotency + atomic progress recompute), `stats/overview`.
  - Telegram Bot Webhook (`POST /api/v1/telegram/webhook`): `/start`, `/app`, `/today`, `/goals`, `/stats`, `/settings`, `/help` va inline tezkor check-in / sozlama tugmalari.
  - Cloudflare Cron (`*/15 * * * *`): AT-MOST-ONCE kunlik va haftalik eslatmalar yuborish hamda stale lease tozalash.
- **Cloudflare Deploy qo‘llanmasi:** Barcha production sozlash qadamlari [docs/cloudflare-deployment.md](docs/cloudflare-deployment.md) faylida batafsil yozilgan.

## Talablar

- Node.js `>= 20` (tekshirilgan: `v24.19.0`)
- npm `>= 10` (tekshirilgan: `11.17.0`)
- Git

> **Windows PowerShell eslatmasi:** Agar PowerShell'da Execution Policy sababli `npm` skripti bloklansa, barcha buyruqlarda `npm` o‘rniga `npm.cmd` ishlating (masalan, `npm.cmd install`).

## O‘rnatish

```powershell
npm.cmd install
```

## Ishga tushirish buyruqlari

### Frontend (Telegram Mini App — Vite)
```powershell
npm.cmd run dev:web
```
Default manzil: `http://localhost:5173`

Demo rejimida (boyitilgan namuna ma’lumotlari bilan) ishga tushirish:
```powershell
$env:VITE_GOALY_API_MODE = "demo"
npm.cmd run dev:web
```

### Cloudflare Workers API (Lokal Wrangler dev)
```powershell
npm.cmd run dev:api
```
Default manzil: `http://127.0.0.1:8787`
Asosiy endpointlar:
- `GET /api/v1/health`
- `POST /api/v1/auth/telegram`
- `GET /api/v1/profile`, `PATCH /api/v1/profile/settings`
- `GET/POST /api/v1/goals`, `GET/PATCH/DELETE /api/v1/goals/:id`
- `GET /api/v1/tasks/today`, `POST /api/v1/tasks`, `PATCH/DELETE /api/v1/tasks/:id`
- `POST /api/v1/goals/:id/check-ins`, `PATCH/DELETE /api/v1/check-ins/:id`
- `GET /api/v1/stats/overview`
- `POST /api/v1/telegram/webhook`

### Telegram Bot Webhook ulash (Cloudflare deploydan so‘ng)
```powershell
npm.cmd run bot:webhook -- --dry-run
npm.cmd run bot:webhook
```
To‘liq ko‘rsatma: [docs/cloudflare-deployment.md](docs/cloudflare-deployment.md).

### Lokal Telegram bot runner (ixtiyoriy long-polling)
```powershell
npm.cmd run bot:local
```
Batafsil: [docs/local-bot-runner.md](docs/local-bot-runner.md).

## Tekshiruv va Build buyruqlari

```powershell
# Barcha workspace'larda TypeScript tekshiruvi
npm.cmd run typecheck

# Barcha workspace'lar va tgcloud testlari
npm.cmd test

# Barcha loyihalarni build qilish (shared + web + api wrangler dry-run)
npm.cmd run build
```

## Muhit o‘zgaruvchilari

- **Frontend (`apps/web/.env.example`):**
  - `VITE_GOALY_API_MODE=mock` — lokal development mock ma’lumotlari.
  - `VITE_GOALY_API_MODE=demo` — ommaviy brauzer demo rejimi (masalan, Cloudflare Pages preview).
  - `VITE_GOALY_API_MODE=http` + `VITE_API_BASE_URL=https://goaly-api.<subdomain>.workers.dev` — real Cloudflare Workers + D1 production rejimi.
  - `VITE_GOALY_API_MODE=telegram` — Telegram Serverless SDK rejimi.
- **Backend (`apps/api/.dev.vars.example` va Cloudflare Worker Secrets):**
  - `BOT_TOKEN`, `JWT_SECRET`, `TELEGRAM_WEBHOOK_SECRET` (production’da `npx.cmd wrangler secret put` orqali saqlanadi).
  - `APP_ENV`, `MINI_APP_URL`, `CORS_ORIGIN` (`apps/api/wrangler.toml` `[vars]` ichida).
  - Hech qachon maxfiy kalit yoki tokenni Git’ga yoki `VITE_*` o‘zgaruvchilariga yozmang.
