import { describe, expect, it } from "vitest";
import { z } from "zod";
import { EnvError, databaseEnvSchema, parseEnv, redisEnvSchema, s3EnvSchema } from "./env";

const schema = databaseEnvSchema.extend(redisEnvSchema.shape).extend(s3EnvSchema.shape);

const valid = {
  DATABASE_URL: "postgres://prism:prism@localhost:5432/prism",
  REDIS_URL: "redis://localhost:6379",
  S3_ENDPOINT: "http://localhost:9000",
  S3_ACCESS_KEY_ID: "prism",
  S3_SECRET_ACCESS_KEY: "secret",
};

function problemsOf(source: Record<string, string | undefined>): readonly string[] {
  try {
    parseEnv(schema, source);
  } catch (error) {
    if (error instanceof EnvError) return error.problems;
    throw error;
  }
  throw new Error("expected parseEnv to throw");
}

describe("parseEnv", () => {
  it("parses a valid environment and applies defaults", () => {
    const env = parseEnv(schema, valid);
    expect(env.S3_REGION).toBe("us-east-1");
    expect(env.S3_FORCE_PATH_STYLE).toBe(true);
    expect(env.S3_BUCKET_ORIGINALS).toBe("originals");
    expect(env.S3_BUCKET_DERIVED).toBe("derived");
  });

  it("converts booleans written as strings", () => {
    expect(parseEnv(schema, { ...valid, S3_FORCE_PATH_STYLE: "false" }).S3_FORCE_PATH_STYLE).toBe(
      false,
    );
  });

  it("names every missing variable", () => {
    expect(problemsOf({})).toEqual([
      "DATABASE_URL: missing",
      "REDIS_URL: missing",
      "S3_ENDPOINT: missing",
      "S3_ACCESS_KEY_ID: missing",
      "S3_SECRET_ACCESS_KEY: missing",
    ]);
  });

  it("treats an empty value as missing", () => {
    expect(problemsOf({ ...valid, S3_SECRET_ACCESS_KEY: "  " })).toEqual([
      "S3_SECRET_ACCESS_KEY: missing",
    ]);
  });

  it("rejects malformed values with a reason", () => {
    expect(
      problemsOf({ ...valid, DATABASE_URL: "mysql://localhost/prism", S3_BUCKET_DERIVED: "A_B" }),
    ).toEqual([
      "DATABASE_URL: must be a postgres:// URL",
      "S3_BUCKET_DERIVED: must be a valid S3 bucket name",
    ]);
  });

  it("puts every problem in the error message", () => {
    expect(() => parseEnv(z.object({ A: z.string(), B: z.string() }), {})).toThrow(
      "Invalid environment configuration:\n  - A: missing\n  - B: missing",
    );
  });
});
