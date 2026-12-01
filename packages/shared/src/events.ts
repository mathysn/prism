import { z } from "zod";
import { mediaStatusSchema } from "./media";
import { idSchema } from "./primitives";

/**
 * Events pushed by `GET /events` (Server-Sent Events). Each SSE message
 * carries one of them as JSON in `data`, with `event` set to its `type`.
 */

/** A media changed status (pending → processing → ready | error). */
export const mediaStatusEventSchema = z.object({
  type: z.literal("media.status"),
  mediaId: idSchema,
  folderId: idSchema,
  status: mediaStatusSchema,
  /** Message shown in the UI when `status` is `error`, null otherwise. */
  error: z.string().nullable(),
});
export type MediaStatusEvent = z.infer<typeof mediaStatusEventSchema>;

/** Every event the front can receive; new kinds join this union. */
export const serverEventSchema = z.discriminatedUnion("type", [mediaStatusEventSchema]);
export type ServerEvent = z.infer<typeof serverEventSchema>;
export type ServerEventType = ServerEvent["type"];
