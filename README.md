# GOALY AI

GOALY AI — Telegram Bot va Telegram Mini App orqali shaxsiy maqsadlarni rejalashtirish va kuzatish loyihasi. Frontend, Telegram Serverless endpoint/task kodi va kelajakdagi Hono API scaffold'i bitta monorepoda saqlanadi.

## Loyiha tuzilmasi (Monorepo)

```text
GOALY-AI/
├── apps/
│   ├── web/        # Telegram Mini App (React + Vite + TypeScript + Tailwind CSS)
│   └── api/        # Hono/Cloudflare Workers health API va PostgreSQL/Neon scaffold'i
├── tgcloud/        # Joriy Mini App endpointlari, SQLite schema va reminder tasklari
├── packages/
│   └── shared/     # Frontend va Backend o‘rtasida umumiy TypeScript tiplari va konstantalar
└── docs/           # Arxitektura, fazalar va release hujjatlari
```

Mini App'ning joriy API yo'li Telegram Serverless endpointlari orqali ishlaydi. `apps/api` hozircha Mini App endpointlarining production backend'i emas; uning PostgreSQL migratsiyalarini `tgcloud` SQLite bazasiga qo'llamang. Arxitektura va release cheklovlari uchun [release readiness audit](docs/release-readiness.md) ni ko'ring.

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

### Hono API scaffold'i (Cloudflare Workers — Wrangler)
```powershell
npm.cmd run dev:api
```
Default manzil: `http://127.0.0.1:8787`
Bu lokal health-only scaffold; Telegram Mini App endpointlari bu serverda mavjud emas. Health endpointlar:
- `GET http://127.0.0.1:8787/health`
- `GET http://127.0.0.1:8787/api/v1/health`

### Local Telegram bot runner (Node.js 24)

`npm.cmd run bot:local` starts a separate long-polling development runner. See [local bot runner instructions](docs/local-bot-runner.md) for protected environment configuration, webhook conflict behavior, and limitations. It is not part of the Telegram Serverless deployment runtime.

## Tekshiruv va Build buyruqlari

```powershell
# Barcha workspace'larda TypeScript tekshiruvi
npm.cmd run typecheck

# Barcha workspace'larda testlarni ishga tushirish
npm.cmd test

# Barcha loyihalarni build qilish
npm.cmd run build
```

## Muhit o‘zgaruvchilari

- Lokal web mock rejimi: `apps/web/.env.example` dagi `VITE_GOALY_API_MODE=mock`. Mock ma'lumotlar faqat xotirada va demo uchun.
- `telegram` rejimi Mini App ichidagi Telegram Serverless SDK'ni talab qiladi; real Telegram runtime brauzerda tasdiqlanmagan.
- `apps/api/.dev.vars.example` dagi `DATABASE_URL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` va `JWT_SECRET` izohlarda berilgan kelajakdagi Hono API scaffold'i uchun. Joriy `tgcloud` endpoint runtime'i ularni talab qilmaydi.
- `tgcloud` CLI deploy ruxsati alohida CLI credential'i yoki CI'da `TGCLOUD_TOKEN` talab qiladi. Tokenni repoga yoki `VITE_` o'zgaruvchilariga qo'ymang. Ushbu auditda credential qiymatlari ko'rilmadi.

Haqiqiy cloud deploy, Telegram initData tekshiruvi, bot bog'lanishi, scheduled tasklar va serverless DB xatti-harakati staging'da tekshirilmagan. Lokal testlar bu tekshiruv o'rnini bosmaydi.
