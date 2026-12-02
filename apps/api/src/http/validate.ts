import type { Context } from "hono";
import type { z } from "zod";
import { ApiError } from "./api-error";

/** Message of the problems that the shared schemas do not word themselves (wrong type, missing field). */
const INVALID_BODY = "La requête est invalide.";

/**
 * Reads the JSON body and validates it with a shared schema. Answers 400 with
 * the first problem's French message (from the schema, such as the folder
 * name rules) when the body is not JSON or does not match.
 */
export async function parseJsonBody<TSchema extends z.ZodType>(
  c: Context,
  schema: TSchema,
): Promise<z.output<TSchema>> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    throw ApiError.badRequest(INVALID_BODY);
  }
  // Messages set on the schema win over this per-parse fallback.
  const result = await schema.safeParseAsync(body, { error: () => INVALID_BODY });
  if (!result.success) {
    throw ApiError.badRequest(result.error.issues[0]?.message ?? INVALID_BODY);
  }
  return result.data;
}
