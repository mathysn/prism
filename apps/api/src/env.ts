import {
  type EnvSource,
  databaseEnvSchema,
  nodeEnvSchema,
  parseEnv,
  portSchema,
  redisEnvSchema,
  s3EnvSchema,
} from "@prism/shared";
import { z } from "zod";

/** Value of BETTER_AUTH_SECRET in .env.example, refused in production. */
export const DEV_AUTH_SECRET = "dev-only-secret-change-me-before-production-0000";

export const authEnvSchema = z.object({
  /** Signs session cookies; at least 32 characters (`openssl rand -base64 32`). */
  BETTER_AUTH_SECRET: z.string().min(32, "must be at least 32 characters"),
  /** Origin the browser uses to reach the app; the only origin trusted by auth. */
  PUBLIC_URL: z
    .url({ protocol: /^https?$/, error: "must be an http(s):// URL" })
    .default("http://localhost:5173"),
  /**
   * Header set by the reverse proxy with the client IP (`cf-connecting-ip`
   * behind Cloudflare Tunnel). Unset: the socket address is used.
   */
  CLIENT_IP_HEADER: z
    .string()
    .regex(/^[a-z0-9-]+$/i, "must be a header name")
    .transform((value) => value.toLowerCase())
    .optional(),
});

export const apiEnvSchema = z
  .object({
    ...nodeEnvSchema.shape,
    ...databaseEnvSchema.shape,
    ...redisEnvSchema.shape,
    ...s3EnvSchema.shape,
    ...authEnvSchema.shape,
    /**
     * Address the browser reaches S3 at, for the signed URLs of the media
     * files (the signature covers the host). Unset: S3_ENDPOINT.
     */
    S3_PUBLIC_ENDPOINT: z
      .url({ protocol: /^https?$/, error: "must be an http(s):// URL" })
      .optional(),
    API_PORT: portSchema.default(3000),
  })
  .refine((env) => env.NODE_ENV !== "production" || env.BETTER_AUTH_SECRET !== DEV_AUTH_SECRET, {
    path: ["BETTER_AUTH_SECRET"],
    error: "the development secret cannot be used in production",
  });

export type ApiEnv = z.output<typeof apiEnvSchema>;

/** Validates the API configuration; throws an `EnvError` listing every problem. */
export function loadApiEnv(source: EnvSource): ApiEnv {
  return parseEnv(apiEnvSchema, source);
}
