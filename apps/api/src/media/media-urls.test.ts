import { describe, expect, it } from "vitest";
import { TEST_S3_ENV } from "../testing/test-app";
import { createS3MediaUrlSigner, signingWindowStart } from "./media-urls";

describe("signingWindowStart", () => {
  it("rounds down to the 5-minute window", () => {
    expect(signingWindowStart(new Date("2026-12-06T10:07:59.999Z")).toISOString()).toBe(
      "2026-12-06T10:05:00.000Z",
    );
    expect(signingWindowStart(new Date("2026-12-06T10:10:00.000Z")).toISOString()).toBe(
      "2026-12-06T10:10:00.000Z",
    );
  });
});

describe("createS3MediaUrlSigner", () => {
  it("keeps the same URL within a window and signs anew in the next one", async () => {
    let now = new Date("2026-12-06T10:05:10Z");
    const signer = createS3MediaUrlSigner(TEST_S3_ENV, () => now);
    const first = await signer.derived("m/thumb");
    now = new Date("2026-12-06T10:09:59Z");
    expect(await signer.derived("m/thumb")).toBe(first);
    now = new Date("2026-12-06T10:10:00Z");
    const next = new URL(await signer.derived("m/thumb"));
    expect(next.href).not.toBe(first);
    expect(next.searchParams.get("X-Amz-Date")).toBe("20261206T101000Z");
    expect(next.searchParams.get("X-Amz-Expires")).toBe("900");
  });

  it("signs for S3_ENDPOINT when no public address is set", async () => {
    const env = { ...TEST_S3_ENV, S3_PUBLIC_ENDPOINT: undefined };
    const url = new URL(await createS3MediaUrlSigner(env).derived("m/thumb"));
    expect(url.origin).toBe("http://minio:9000");
  });
});
