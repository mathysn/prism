import { createDb } from "@prism/db";
import { EnvError } from "@prism/shared";
import sharp from "sharp";
import { type WorkerEnv, loadWorkerEnv } from "./env";
import { startMediaWorker } from "./media/media-worker";
import { SHARP_DECODES_HEIC } from "./photos/decode";
import { createS3MediaStorage } from "./storage/s3-media-storage";

function loadEnvOrExit(): WorkerEnv {
  try {
    return loadWorkerEnv(process.env);
  } catch (error) {
    if (error instanceof EnvError) {
      console.error(`[worker] ${error.message}\nSee .env.example.`);
      process.exit(1);
    }
    throw error;
  }
}

const env = loadEnvOrExit();

// A long-running process: libvips' operation cache only grows the memory.
sharp.cache(false);

const { db, close: closeDb } = createDb(env.DATABASE_URL, { max: env.WORKER_CONCURRENCY + 1 });
const storage = createS3MediaStorage(env);
const mediaWorker = startMediaWorker(
  { db, storage, timeZone: env.PHOTO_TIMEZONE },
  { redisUrl: env.REDIS_URL, concurrency: env.WORKER_CONCURRENCY },
);

console.log(
  `[worker] media queue started (concurrency ${String(env.WORKER_CONCURRENCY)}, HEIC decoded by ${SHARP_DECODES_HEIC ? "libvips" : "libheif-js"}, EXIF dates in ${env.PHOTO_TIMEZONE})`,
);

let stopping = false;
async function stop(signal: string) {
  if (stopping) return;
  stopping = true;
  console.log(`[worker] ${signal}: finishing the running jobs`);
  await mediaWorker.close();
  storage.close();
  await closeDb();
  process.exit(0);
}
process.on("SIGINT", () => void stop("SIGINT"));
process.on("SIGTERM", () => void stop("SIGTERM"));
