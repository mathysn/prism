import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Schema = typeof schema;

/** Any Drizzle Postgres database (postgres.js in the app, PGlite in tests). */
export type Db = PgDatabase<PgQueryResultHKT, Schema>;

/** Opens a connection pool; call `close()` when the process is done with it. */
export function createDb(databaseUrl: string, options: { max?: number } = {}) {
  const client = postgres(databaseUrl, { max: options.max ?? 10, onnotice: () => undefined });
  const db = drizzle({ client, schema });
  return { db, close: () => client.end() };
}
