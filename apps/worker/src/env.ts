import {
  type EnvSource,
  databaseEnvSchema,
  nodeEnvSchema,
  parseEnv,
  redisEnvSchema,
  s3EnvSchema,
} from "@prism/shared";
import { z } from "zod";

export const workerEnvSchema = z.object({
  ...nodeEnvSchema.shape,
  ...databaseEnvSchema.shape,
  ...redisEnvSchema.shape,
  ...s3EnvSchema.shape,
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(2),
});

export type WorkerEnv = z.output<typeof workerEnvSchema>;

/** Validates the worker configuration; throws an `EnvError` listing every problem. */
export function loadWorkerEnv(source: EnvSource): WorkerEnv {
  return parseEnv(workerEnvSchema, source);
}
