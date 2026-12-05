import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDb } from "./client";
import { loadDbScriptEnv } from "./db-env";
import { migrationsFolder } from "./migrations";

const env = loadDbScriptEnv("db:migrate");
const { db, close } = createDb(env.DATABASE_URL, { max: 1 });

try {
  await migrate(db, { migrationsFolder });
  console.log("[db:migrate] database is up to date");
} finally {
  await close();
}
