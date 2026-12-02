import { serve } from "@hono/node-server";
import { EnvError } from "@prism/shared";
import { createApp } from "./app";
import { createAuth } from "./auth/auth";
import { clientIpResolver } from "./auth/client-ip";
import { createDb } from "./db/client";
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
const { db, close } = createDb(env.DATABASE_URL);
const auth = createAuth({ db, secret: env.BETTER_AUTH_SECRET, publicUrl: env.PUBLIC_URL });
const app = createApp({ db, auth, getClientIp: clientIpResolver(env.CLIENT_IP_HEADER) });

const server = serve({ fetch: app.fetch, port: env.API_PORT }, (info) => {
  console.log(`[api] listening on http://localhost:${info.port}`);
});

function shutdown() {
  server.close(() => {
    void close().finally(() => process.exit(0));
  });
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
