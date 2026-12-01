import { z } from "zod";

/** Response of `GET /health` on the API. */
export const healthResponseSchema = z.object({
  status: z.literal("ok"),
  service: z.string(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
