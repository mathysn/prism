import { createDb } from "@prism/db";
import { EnvError } from "@prism/shared";
import sharp from "sharp";
import { type WorkerEnv, loadWorkerEnv } from "./env";
import { startMediaWorker } from "./media/media-worker";
import { SHARP_DECODES_HEIC } from "./photos/decode";
import { createS3MediaStorage } from "./storage/s3-media-storage";
import { type VideoTools, detectVideoTools } from "./videos/encode";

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

/** Without ffmpeg the photos are still processed; the videos wait in their queue. */
async function videoToolsOrNull(): Promise<VideoTools | null> {
  try {
    return await detectVideoTools(
      { ffmpeg: env.FFMPEG_PATH, ffprobe: env.FFPROBE_PATH },
      env.VIDEO_ENCODER,
    );
  } catch (error) {
    console.error(
      `[worker] ffmpeg or ffprobe not usable (${error instanceof Error ? error.message : String(error)}): videos will wait. Install ffmpeg or set FFMPEG_PATH and FFPROBE_PATH.`,
    );
    return null;
  }
}

const video = await videoToolsOrNull();
// Photo jobs, the video job and the sweep.
const { db, close: closeDb } = createDb(env.DATABASE_URL, { max: env.WORKER_CONCURRENCY + 2 });
const storage = createS3MediaStorage(env);
const mediaWorker = startMediaWorker(
  { db, storage, timeZone: env.PHOTO_TIMEZONE, video: video ?? undefined },
  { redisUrl: env.REDIS_URL, concurrency: env.WORKER_CONCURRENCY },
);

console.log(
  `[worker] media queue started (concurrency ${String(env.WORKER_CONCURRENCY)}, HEIC decoded by ${SHARP_DECODES_HEIC ? "libvips" : "libheif-js"}, EXIF dates in ${env.PHOTO_TIMEZONE})`,
);
if (video) {
  console.log(
    `[worker] video queue started (one at a time, H.264 by ${video.encoder === "h264_nvenc" ? "NVENC" : "libx264"}, HDR ${video.toneMap ? "tone mapped" : "not tone mapped: zscale missing"})`,
  );
}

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
