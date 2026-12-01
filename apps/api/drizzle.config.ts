import { defineConfig } from "drizzle-kit";

// `generate` only reads the schema; `migrate` and `seed` run through
// src/db/migrate.ts and src/db/seed.ts, which validate DATABASE_URL.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  strict: true,
  verbose: true,
});
