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

export const apiEnvSchema = z.object({
  ...nodeEnvSchema.shape,
  ...databaseEnvSchema.shape,
  ...redisEnvSchema.shape,
  ...s3EnvSchema.shape,
  API_PORT: portSchema.default(3000),
});

export type ApiEnv = z.output<typeof apiEnvSchema>;

/** Validates the API configuration; throws an `EnvError` listing every problem. */
export function loadApiEnv(source: EnvSource): ApiEnv {
  return parseEnv(apiEnvSchema, source);
}
