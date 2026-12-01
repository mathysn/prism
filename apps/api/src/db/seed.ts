import { createDb } from "./client";
import { loadDbScriptEnv } from "./db-env";
import { DEMO_USER, seedDemo } from "./seed-data";

const env = loadDbScriptEnv("db:seed");
if (env.NODE_ENV === "production") {
  console.error("[db:seed] refusing to seed demo data in production");
  process.exit(1);
}

const { db, close } = createDb(env.DATABASE_URL, { max: 1 });

try {
  const { folderCount } = await seedDemo(db);
  console.log(`[db:seed] ${DEMO_USER.email}: ${folderCount} folders (root included)`);
} finally {
  await close();
}
