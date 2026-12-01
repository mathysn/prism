import { APP_NAME, type HealthResponse } from "@prism/shared";
import { Hono } from "hono";

export function createApp() {
  const app = new Hono();

  app.get("/health", (c) =>
    c.json({ status: "ok", service: `${APP_NAME} api` } satisfies HealthResponse),
  );

  return app;
}
