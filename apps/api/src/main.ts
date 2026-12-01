import { serve } from "@hono/node-server";
import { EnvError } from "@prism/shared";
import { createApp } from "./app";
import { type ApiEnv, loadApiEnv } from "./env";

function loadEnvOrExit(): ApiEnv {
  try {
    return loadApiEnv(process.env);
  } catch (error) {
    if (error instanceof EnvError) {
      console.error(`[api] ${error.message}\nSee .env.example.`);
      process.exit(1);
    }
    throw error;
  }
}

const env = loadEnvOrExit();

serve({ fetch: createApp().fetch, port: env.API_PORT }, (info) => {
  console.log(`[api] listening on http://localhost:${info.port}`);
});
