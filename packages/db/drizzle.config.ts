import { defineConfig } from "drizzle-kit";

// `generate` only reads the schema; `migrate` and `seed` run through
// src/migrate.ts (this package) and apps/api/src/db/seed.ts, which validate DATABASE_URL.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema.ts",
  out: "./drizzle",
  strict: true,
  verbose: true,
});
