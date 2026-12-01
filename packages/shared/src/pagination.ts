import { z } from "zod";

export const PAGE_SIZE_DEFAULT = 60;
export const PAGE_SIZE_MAX = 200;

/**
 * Query string of a cursor-paginated list (`?cursor=…&limit=…`).
 * The cursor is opaque to the front: it only sends back `nextCursor`.
 */
export const cursorQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(PAGE_SIZE_MAX).default(PAGE_SIZE_DEFAULT),
});
export type CursorQuery = z.infer<typeof cursorQuerySchema>;

/** A page of `item`; `nextCursor` is null on the last page. */
export function cursorPageSchema<T extends z.ZodType>(item: T) {
  return z.object({
    items: z.array(item),
    nextCursor: z.string().min(1).nullable(),
  });
}

export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
}
