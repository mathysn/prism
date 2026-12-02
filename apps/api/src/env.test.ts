import { EnvError } from "@prism/shared";
import { describe, expect, it } from "vitest";
import { DEV_AUTH_SECRET, loadApiEnv } from "./env";

const valid = {
  DATABASE_URL: "postgres://prism:prism@localhost:5432/prism",
  REDIS_URL: "redis://localhost:6379",
  S3_ENDPOINT: "http://localhost:9000",
  S3_ACCESS_KEY_ID: "prism",
  S3_SECRET_ACCESS_KEY: "secret",
  BETTER_AUTH_SECRET: DEV_AUTH_SECRET,
};

describe("loadApiEnv", () => {
  it("accepts the documented variables and applies defaults", () => {
    const env = loadApiEnv(valid);
    expect(env.API_PORT).toBe(3000);
    expect(env.NODE_ENV).toBe("development");
  });

  it("coerces the port", () => {
    expect(loadApiEnv({ ...valid, API_PORT: "4000" }).API_PORT).toBe(4000);
  });

  it("fails explicitly when a variable is missing", () => {
    const withoutDatabase = { ...valid, DATABASE_URL: undefined };
    expect(() => loadApiEnv(withoutDatabase)).toThrow(EnvError);
    expect(() => loadApiEnv(withoutDatabase)).toThrow("DATABASE_URL: missing");
  });

  it("rejects an invalid port", () => {
    expect(() => loadApiEnv({ ...valid, API_PORT: "70000" })).toThrow(/API_PORT/);
  });

  it("requires an auth secret of at least 32 characters", () => {
    expect(() => loadApiEnv({ ...valid, BETTER_AUTH_SECRET: "short" })).toThrow(
      /BETTER_AUTH_SECRET/,
    );
  });

  it("refuses the development secret in production", () => {
    expect(() => loadApiEnv({ ...valid, NODE_ENV: "production" })).toThrow(
      "BETTER_AUTH_SECRET: the development secret cannot be used in production",
    );
  });

  it("defaults PUBLIC_URL and lowercases CLIENT_IP_HEADER", () => {
    const env = loadApiEnv({ ...valid, CLIENT_IP_HEADER: "CF-Connecting-IP" });
    expect(env.PUBLIC_URL).toBe("http://localhost:5173");
    expect(env.CLIENT_IP_HEADER).toBe("cf-connecting-ip");
  });
});
