# GOALY AI

GOALY AI — Telegram Bot va Telegram Mini App orqali foydalanuvchilarga shaxsiy maqsadlarini yaratish, rejalashtirish va kuzatish imkonini beradigan platforma.

## Loyiha tuzilmasi (Monorepo)

```text
GOALY-AI/
├── apps/
│   ├── web/        # Telegram Mini App (React + Vite + TypeScript + Tailwind CSS)
│   └── api/        # Backend API (Cloudflare Workers + Hono + Drizzle/Neon tayyorgarligi)
├── packages/
│   └── shared/     # Frontend va Backend o‘rtasida umumiy TypeScript tiplari va konstantalar
└── docs/           # Arxitektura va texnik hujjatlar
```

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

### Backend (Cloudflare Workers — Wrangler)
```powershell
npm.cmd run dev:api
```
Default manzil: `http://127.0.0.1:8787`
Health endpointlar:
- `GET http://127.0.0.1:8787/health`
- `GET http://127.0.0.1:8787/api/v1/health`

## Tekshiruv va Build buyruqlari

```powershell
# Barcha workspace'larda TypeScript tekshiruvi
npm.cmd run typecheck

# Barcha workspace'larda testlarni ishga tushirish
npm.cmd test

# Barcha loyihalarni build qilish
npm.cmd run build
```

## Muhit o‘zgaruvchilari (keyingi bosqichlar uchun)

- Frontend namunasi: `apps/web/.env.example`
- Backend namunasi: `apps/api/.dev.vars.example`

Hozirgi (0-bosqich) holatda hech qanday tashqi servis (Neon, Telegram Bot, Auth, AI, to‘lov tizimi) ulanmagan.
