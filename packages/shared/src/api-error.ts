import { z } from "zod";

/** Error codes of the API routes (outside Better Auth's `/auth/*`). */
export const apiErrorCodes = [
  "bad_request",
  "unauthorized",
  "not_found",
  "conflict",
  "payload_too_large",
  "unsupported_media_type",
  "internal",
] as const;
export const apiErrorCodeSchema = z.enum(apiErrorCodes);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

/** Body of every error response: a stable code and a French message for the UI. */
export const apiErrorSchema = z.object({
  error: apiErrorCodeSchema,
  message: z.string(),
});
export type ApiErrorBody = z.infer<typeof apiErrorSchema>;
