import { defineConfig } from 'drizzle-kit';

// Neon PostgreSQL + Drizzle ORM migratsiya konfiguratsiyasi (1-bosqich uchun tayyorgarlik)
export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? '',
  },
  strict: true,
  verbose: true,
});
