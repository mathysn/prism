/**
 * Database layer shared by the API and the worker: Drizzle schema, client,
 * migrations. Queries that belong to one app stay in that app.
 * Tests use `@prism/db/testing` (PGlite, in memory).
 */
export * from "./schema";
export * as schema from "./schema";
export * from "./client";
export * from "./migrations";
export * from "./db-env";
