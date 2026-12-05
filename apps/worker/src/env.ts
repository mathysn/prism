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
  /** Photo jobs in parallel. Videos always run one at a time. */
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(2),
  /** Time zone of the EXIF dates written without an offset (most cameras). */
  PHOTO_TIMEZONE: z
    .string()
    .refine(isTimeZone, "must be an IANA time zone, e.g. Europe/Paris")
    .default("Europe/Paris"),
  /** ffmpeg and ffprobe binaries (PATH by default). */
  FFMPEG_PATH: z.string().min(1).default("ffmpeg"),
  FFPROBE_PATH: z.string().min(1).default("ffprobe"),
  /**
   * H.264 encoder of the videos. `auto` tries NVENC (NVIDIA GPU) at start and
   * falls back to libx264 (CPU).
   */
  VIDEO_ENCODER: z.enum(["auto", "h264_nvenc", "libx264"]).default("auto"),
});

export type WorkerEnv = z.output<typeof workerEnvSchema>;

/** Validates the worker configuration; throws an `EnvError` listing every problem. */
export function loadWorkerEnv(source: EnvSource): WorkerEnv {
  return parseEnv(workerEnvSchema, source);
}
