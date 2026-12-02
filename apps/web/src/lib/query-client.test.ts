import { describe, expect, it, vi } from "vitest";
import { ApiRequestError } from "./api-client";
import { createQueryClient, shouldRetry } from "./query-client";

const http = (status: number) => new ApiRequestError("http", "x", status);

describe("shouldRetry", () => {
  it("retries what can succeed later, twice at most", () => {
    expect(shouldRetry(0, new ApiRequestError("network", "x"))).toBe(true);
    expect(shouldRetry(1, http(503))).toBe(true);
    expect(shouldRetry(0, http(429))).toBe(true);
    expect(shouldRetry(2, http(503))).toBe(false);
  });

  it("never retries a client error or a broken contract", () => {
    expect(shouldRetry(0, http(400))).toBe(false);
    expect(shouldRetry(0, http(401))).toBe(false);
    expect(shouldRetry(0, http(404))).toBe(false);
    expect(shouldRetry(0, new ApiRequestError("contract", "x", 200))).toBe(false);
    expect(shouldRetry(0, new Error("bug"))).toBe(false);
  });
});

describe("createQueryClient", () => {
  it("reports a 401 from any query", async () => {
    const onUnauthorized = vi.fn();
    const client = createQueryClient({ onUnauthorized });
    await client
      .query({ queryKey: ["folders"], queryFn: () => Promise.reject(http(401)) })
      .catch(() => undefined);
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it("ignores other failures", async () => {
    const onUnauthorized = vi.fn();
    const client = createQueryClient({ onUnauthorized });
    await client
      .query({ queryKey: ["folders"], queryFn: () => Promise.reject(http(404)) })
      .catch(() => undefined);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});
