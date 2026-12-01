import { z } from "zod";

/**
 * Environment variables shared by the API and the worker.
 * Each app composes the fragments it needs and calls `parseEnv` at startup.
 */

export const nodeEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

export const databaseEnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: "must be a postgres:// URL" }),
});

export const redisEnvSchema = z.object({
  REDIS_URL: z.url({ protocol: /^rediss?$/, error: "must be a redis:// or rediss:// URL" }),
});

const bucketName = z
  .string()
  .regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, "must be a valid S3 bucket name");

export const s3EnvSchema = z.object({
  S3_ENDPOINT: z.url({ protocol: /^https?$/, error: "must be an http(s):// URL" }),
  S3_REGION: z.string().min(1).default("us-east-1"),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: z.stringbool().default(true),
  S3_BUCKET_ORIGINALS: bucketName.default("originals"),
  S3_BUCKET_DERIVED: bucketName.default("derived"),
});

export const portSchema = z.coerce.number().int().min(1).max(65_535);

export type EnvSource = Readonly<Record<string, string | undefined>>;

/** Thrown when the environment does not match its schema; lists every problem. */
export class EnvError extends Error {
  readonly problems: readonly string[];

  constructor(problems: readonly string[]) {
    super(`Invalid environment configuration:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.name = "EnvError";
    this.problems = problems;
  }
}

/**
 * Validates `source` (usually `process.env`) against `schema`.
 * Empty values count as missing, so `FOO=` in .env falls back to the default
 * or fails like an absent variable.
 */
export function parseEnv<T extends z.ZodType>(schema: T, source: EnvSource): z.output<T> {
  const cleaned = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value !== undefined && value.trim() !== ""),
  );
  const result = schema.safeParse(cleaned);
  if (result.success) {
    return result.data;
  }
  throw new EnvError(
    result.error.issues.map((issue) => {
      const name = issue.path.join(".") || "(root)";
      const reason =
        issue.code === "invalid_type" && issue.input === undefined ? "missing" : issue.message;
      return `${name}: ${reason}`;
    }),
  );
}
