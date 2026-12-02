import { Hono } from "hono";
import { expect, it } from "vitest";
import { clientIpResolver } from "./client-ip";

function appWith(header?: string) {
  const resolve = clientIpResolver(header);
  return new Hono().get("/", (c) => c.text(resolve(c) ?? "none"));
}

it("reads the trusted proxy header when configured", async () => {
  const response = await appWith("cf-connecting-ip").request("/", {
    headers: { "cf-connecting-ip": "198.51.100.7", "x-forwarded-for": "10.0.0.1" },
  });
  expect(await response.text()).toBe("198.51.100.7");
});

it("ignores forwarded headers without a trusted proxy", async () => {
  // No socket under app.request(), so nothing can be resolved.
  const response = await appWith().request("/", { headers: { "x-forwarded-for": "10.0.0.1" } });
  expect(await response.text()).toBe("none");
});
