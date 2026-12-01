import { z } from "zod";

/** Folder and media ids (PostgreSQL `uuid`, generated server-side). */
export const idSchema = z.uuid();

/**
 * Dates on the wire: ISO 8601 strings, as `JSON.stringify(new Date())` writes
 * them. The front converts with `new Date(value)` where it needs arithmetic.
 */
export const timestampSchema = z.iso.datetime({ offset: true });
