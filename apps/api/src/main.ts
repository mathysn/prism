import { serve } from "@hono/node-server";
import { createDb } from "@prism/db";
import { EnvError } from "@prism/shared";
import { createApp } from "./app";
import { createAuth } from "./auth/auth";
import { clientIpResolver } from "./auth/client-ip";
import { type ApiEnv, loadApiEnv } from "./env";
import { EventHub } from "./events/event-hub";
import { createMediaEventRelay } from "./events/media-event-relay";
import { startQueueEvents } from "./events/queue-events";
import { createS3MediaUrlSigner } from "./media/media-urls";
import { createMediaQueue } from "./uploads/media-queue";
import { purgeUploadSessions } from "./uploads/purge-upload-sessions";
import { createS3UploadStore } from "./uploads/s3-upload-store";
import { startUploadCleanup } from "./uploads/upload-cleanup";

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
const mediaQueue = createMediaQueue(env.REDIS_URL);
const datastore = createS3UploadStore(env);
const hub = new EventHub();
const app = createApp({
  db,
  auth,
  getClientIp: clientIpResolver(env.CLIENT_IP_HEADER),
  uploads: { datastore, enqueueMediaJob: mediaQueue.enqueue },
  hub,
  mediaJobs: mediaQueue,
  mediaUrls: createS3MediaUrlSigner(env),
});
const queueEvents = startQueueEvents(env.REDIS_URL, createMediaEventRelay({ db, hub }));
const uploadCleanup = startUploadCleanup(env.REDIS_URL, () =>
  purgeUploadSessions({ db, datastore }),
);

const server = serve({ fetch: app.fetch, port: env.API_PORT }, (info) => {
  console.log(`[api] listening on http://localhost:${info.port}`);
});

function shutdown() {
  // Open event streams would hold `server.close` forever.
  hub.close();
  server.close(() => {
    void Promise.allSettled([
      close(),
      mediaQueue.close(),
      uploadCleanup.close(),
      queueEvents.close(),
    ]).finally(() => process.exit(0));
  });
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
