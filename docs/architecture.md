# GOALY AI — Arxitektura qaydnomasi (0-bosqich)

## Tasdiqlangan texnologiyalar
- **Monorepo:** `npm workspaces` (`apps/web`, `apps/api`, `packages/shared`)
- **Frontend:** React + Vite + TypeScript + Tailwind CSS (sof statik SPA)
- **Backend:** Cloudflare Workers + Hono + TypeScript
- **Database (tayyorgarlik):** Neon PostgreSQL (`@neondatabase/serverless`) + Drizzle ORM
- **Bot integratsiyasi (keyingi bosqich):** Telegram Bot API (Webhook)

## Muhim arxitektura tamoyillari
1. **Hosting mustaqilligi:** `apps/web` sof statik Vite SPA sifatida yig‘iladi (`apps/web/dist`). Vercel va Cloudflare Pages orasida kod o‘zgartirmasdan ko‘chish mumkin.
2. **Alohida Telegram `initData` autentifikatsiya moduli:** Keyingi bosqichda `apps/api/src/modules/auth/` ichida HMAC-SHA256 imzo tekshiruvi va sessiya boshqaruvi mustaqil modul sifatida yoziladi.
3. **Takroriy eslatmalardan himoya (Idempotency):** Cron trigger orqali yuboriladigan eslatmalar noyob yetkazib berish kaliti (`reminder_deliveries`) bilan himoyalanadi.
4. **Minimal va kengaytiriladigan DB sxema:** MVP jadvallari (`users`, `goals`, `milestones`, `tasks`, `check_ins`, `reminder_deliveries`) keyingi bosqichda `apps/api/src/db/schema.ts` ichida aniqlanadi.
5. **AI'ga tayyor rejalashtirish qatlami:** Hozircha barcha funksiyalar oddiy deterministik algoritmlar bilan ishlaydi; kelajakda AI ulash uchun umumiy `PlanningEngine` interfeysi ajratiladi.
6. **Testlash:** Har bir muhim modul (auth, algoritmlar, progress/streak, eslatmalar deduplikatsiyasi, API/IDOR himoyasi) uchun Vitest testlari yoziladi.
