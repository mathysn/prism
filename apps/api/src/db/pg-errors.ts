/** Postgres SQLSTATE of a unique constraint violation. */
export const UNIQUE_VIOLATION = "23505";

/** Postgres SQLSTATE of a failed query, looking through Drizzle's wrapper (`cause`). */
export function pgErrorCode(error: unknown): string | undefined {
  let current: unknown = error;
  while (current instanceof Error) {
    if ("code" in current && typeof current.code === "string") {
      return current.code;
    }
    current = current.cause;
  }
  return undefined;
}

/** True when the query failed on a unique constraint (any of them). */
export function isUniqueViolation(error: unknown): boolean {
  return pgErrorCode(error) === UNIQUE_VIOLATION;
}
