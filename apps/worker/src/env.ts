import {
  type EnvSource,
  databaseEnvSchema,
  nodeEnvSchema,
  parseEnv,
  redisEnvSchema,
  s3EnvSchema,
} from "@prism/shared";
import { z } from "zod";
import { isTimeZone } from "./photos/zoned-time";

export const workerEnvSchema = z.object({
  ...nodeEnvSchema.shape,
  ...databaseEnvSchema.shape,
  ...redisEnvSchema.shape,
  ...s3EnvSchema.shape,
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(2),
  /** Time zone of the EXIF dates written without an offset (most cameras). */
  PHOTO_TIMEZONE: z
    .string()
    .refine(isTimeZone, "must be an IANA time zone, e.g. Europe/Paris")
    .default("Europe/Paris"),
});

export type WorkerEnv = z.output<typeof workerEnvSchema>;

/** Validates the worker configuration; throws an `EnvError` listing every problem. */
export function loadWorkerEnv(source: EnvSource): WorkerEnv {
  return parseEnv(workerEnvSchema, source);
}
