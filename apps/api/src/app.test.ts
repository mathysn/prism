import { healthResponseSchema } from "@prism/shared";
import { expect, it } from "vitest";
import { createApp } from "./app";

it("answers GET /health", async () => {
  const response = await createApp().request("/health");
  expect(response.status).toBe(200);
  expect(healthResponseSchema.parse(await response.json())).toEqual({
    status: "ok",
    service: "Prism api",
  });
});
