import { EnvError } from "@prism/shared";
import { describe, expect, it } from "vitest";
import { loadWorkerEnv } from "./env";

const valid = {
  DATABASE_URL: "postgres://prism:prism@localhost:5432/prism",
  REDIS_URL: "redis://localhost:6379",
  S3_ENDPOINT: "http://localhost:9000",
  S3_ACCESS_KEY_ID: "prism",
  S3_SECRET_ACCESS_KEY: "secret",
};

describe("loadWorkerEnv", () => {
  it("accepts the documented variables and applies defaults", () => {
    expect(loadWorkerEnv(valid).WORKER_CONCURRENCY).toBe(2);
  });

  it("fails explicitly when a variable is missing", () => {
    const withoutRedis = { ...valid, REDIS_URL: undefined };
    expect(() => loadWorkerEnv(withoutRedis)).toThrow(EnvError);
    expect(() => loadWorkerEnv(withoutRedis)).toThrow("REDIS_URL: missing");
  });

  it("reads EXIF dates in Paris time unless told otherwise", () => {
    expect(loadWorkerEnv(valid).PHOTO_TIMEZONE).toBe("Europe/Paris");
    expect(loadWorkerEnv({ ...valid, PHOTO_TIMEZONE: "America/Montreal" }).PHOTO_TIMEZONE).toBe(
      "America/Montreal",
    );
    expect(() => loadWorkerEnv({ ...valid, PHOTO_TIMEZONE: "Paris" })).toThrow(/PHOTO_TIMEZONE/);
  });

  it("rejects a concurrency of zero", () => {
    expect(() => loadWorkerEnv({ ...valid, WORKER_CONCURRENCY: "0" })).toThrow(
      /WORKER_CONCURRENCY/,
    );
  });
});
