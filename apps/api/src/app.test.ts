import { healthResponseSchema } from "@prism/shared";
import { expect, it } from "vitest";
import { createTestApp } from "./testing/test-app";

it("answers GET /health without a session", async () => {
  const { app } = await createTestApp();
  const response = await app.request("/health");
  expect(response.status).toBe(200);
  expect(healthResponseSchema.parse(await response.json())).toEqual({
    status: "ok",
    service: "Prism api",
  });
});
