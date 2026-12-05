import { createHash } from "node:crypto";
import { access, mkdir, rename } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runFfmpeg } from "../ffmpeg";

/** A test video, made by ffmpeg from its test pattern and a tone. */
export interface VideoSpec {
  width: number;
  height: number;
  seconds?: number;
  fps?: number;
  codec?: "h264" | "hevc" | "h264_10bit";
  audio?: "aac" | "pcm" | "none";
  container?: "mp4" | "mov" | "mkv";
  /** Display matrix, as phones write it for a portrait video. */
  rotation?: 0 | 90;
  /** Container tags (creation date, location…). */
  tags?: Record<string, string>;
}

const VIDEO_CODECS = {
  h264: ["-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p"],
  h264_10bit: ["-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p10le"],
  hevc: ["-c:v", "libx265", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-tag:v", "hvc1"],
} as const;

const CACHE = join(tmpdir(), "prism-test-videos");

/**
 * Path of a video matching `spec`, made on first use and kept in the system's
 * temporary folder (same spec, same file), so the tests need no binary fixture.
 */
export async function makeVideo(spec: VideoSpec): Promise<string> {
  const {
    width,
    height,
    seconds = 2,
    fps = 10,
    codec = "h264",
    audio = "aac",
    container = "mp4",
    rotation = 0,
    tags = {},
  } = spec;
  const hash = createHash("sha256").update(JSON.stringify(spec)).digest("hex").slice(0, 16);
  const path = join(CACHE, `${hash}.${container}`);
  try {
    await access(path);
    return path;
  } catch {
    // Not made yet.
  }
  await mkdir(CACHE, { recursive: true });
  const base = join(CACHE, `${hash}.base.${container}`);
  const size = `${String(width)}x${String(height)}`;
  await runFfmpeg("ffmpeg", [
    ...["-f", "lavfi", "-i", `testsrc2=s=${size}:r=${String(fps)}:d=${String(seconds)}`],
    ...(audio === "none"
      ? []
      : ["-f", "lavfi", "-i", `sine=f=440:sample_rate=48000:d=${String(seconds)}`]),
    ...VIDEO_CODECS[codec],
    ...(audio === "aac" ? ["-c:a", "aac", "-b:a", "96k"] : []),
    ...(audio === "pcm" ? ["-c:a", "pcm_s16le"] : []),
    "-shortest",
    base,
  ]);
  // Rotation and tags go in a second pass: `-display_rotation` is an input option.
  const tagArgs = Object.entries(tags).flatMap(([name, value]) => [
    "-metadata",
    `${name}=${value}`,
  ]);
  const temporary = join(CACHE, `${hash}.tmp.${container}`);
  await runFfmpeg("ffmpeg", [
    ...(rotation === 0 ? [] : ["-display_rotation", String(rotation)]),
    ...["-i", base, "-map", "0", "-c", "copy", ...tagArgs],
    ...(container === "mkv" ? [] : ["-movflags", "use_metadata_tags"]),
    temporary,
  ]);
  await rename(temporary, path);
  return path;
}
