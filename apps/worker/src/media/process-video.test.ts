import { readFile } from "node:fs/promises";
import { media, mediaVariants } from "@prism/db";
import type { MediaProgress } from "@prism/shared";
import { UnrecoverableError } from "bullmq";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type VideoTools, detectVideoTools } from "../videos/encode";
import { parseMasterPlaylist, parseMediaPlaylist } from "../videos/playlist";
import { type VideoSpec, makeVideo } from "../videos/testing/make-video";
import type { MediaJobDeps } from "./process-media";
import { MEDIA_ERROR_MESSAGES, type MediaJobLike, runMediaJob } from "./run-media-job";
import { createMediaTestEnv } from "./testing/media-fixtures";

let tools: VideoTools;
let t: Awaited<ReturnType<typeof createMediaTestEnv>>;
/** Every master playlist written, in order. */
let masters: string[];
let deps: MediaJobDeps;

beforeAll(async () => {
  tools = await detectVideoTools({ ffmpeg: "ffmpeg", ffprobe: "ffprobe" }, "libx264");
});
beforeEach(async () => {
  t = await createMediaTestEnv();
  masters = [];
  const { storage } = t.deps;
  deps = {
    ...t.deps,
    video: tools,
    storage: {
      ...storage,
      putDerived: (key, body, contentType) => {
        if (key.endsWith("/hls_master")) masters.push(body.toString("utf8"));
        return storage.putDerived(key, body, contentType);
      },
    },
  };
});
afterEach(async () => {
  await t.client.close();
});

const job = (mediaId: string, attemptsMade = 0): MediaJobLike => ({
  id: mediaId,
  data: { mediaId },
  attemptsMade,
  opts: { attempts: 3 },
});

async function addVideo(spec: VideoSpec, name = "clip.mp4") {
  const bytes = await readFile(await makeVideo(spec));
  return t.addUploaded({ name, bytes }, { type: "video", mime: "video/mp4" });
}

async function mediaRow(id: string) {
  const [row] = await t.db.select().from(media).where(eq(media.id, id));
  return row;
}

async function variantsOf(id: string) {
  const rows = await t.db.select().from(mediaVariants).where(eq(mediaVariants.mediaId, id));
  return new Map(rows.map((row) => [row.kind, row]));
}

const kindsOf = (master: string | undefined) =>
  parseMasterPlaylist(master ?? "").map((entry) => entry.kind);

describe("video jobs", () => {
  it("probes, makes the poster, then each rendition, 720p first, and marks the video ready", async () => {
    const uploaded = await addVideo({
      width: 1920,
      height: 1080,
      seconds: 5,
      tags: {
        "com.apple.quicktime.creationdate": "2024-07-14T18:32:05+0200",
        "com.apple.quicktime.location.ISO6709": "+48.8584+002.2945+035.000/",
        "com.apple.quicktime.make": "Apple",
      },
    });
    const progress: MediaProgress[] = [];
    await expect(
      runMediaJob(deps, job(uploaded.id), {
        onProgress: (p) => {
          progress.push(p);
          return Promise.resolve();
        },
      }),
    ).resolves.toBe("ready");

    const row = await mediaRow(uploaded.id);
    expect(row).toMatchObject({
      status: "ready",
      error: null,
      width: 1920,
      height: 1080,
      durationS: 5,
      lat: 48.8584,
      lng: 2.2945,
    });
    expect(row?.takenAt.toISOString()).toBe("2024-07-14T16:32:05.000Z");
    expect(row?.exif).toMatchObject({ Make: "Apple", VideoCodec: "h264", AudioCodec: "aac" });
    expect(row?.blurhash).toHaveLength(28);
    expect(row?.sha256).toMatch(/^[0-9a-f]{64}$/);

    const variants = await variantsOf(uploaded.id);
    expect([...variants.keys()].sort()).toEqual(
      ["hls_1080p", "hls_360p", "hls_720p", "hls_master", "hls_original", "poster", "thumb"].sort(),
    );
    expect(variants.get("poster")).toMatchObject({
      s3Key: `${uploaded.id}/poster`,
      mime: "image/webp",
      width: 1920,
      height: 1080,
    });
    expect(variants.get("thumb")).toMatchObject({ width: 711, height: 400 });
    expect(variants.get("hls_720p")).toMatchObject({
      s3Key: `${uploaded.id}/hls_720p/index.m3u8`,
      mime: "application/vnd.apple.mpegurl",
      width: 1280,
      height: 720,
    });
    expect(variants.get("hls_master")?.s3Key).toBe(`${uploaded.id}/hls_master`);

    // Each rendition's files sit under {mediaId}/{kind}/, playlist included.
    const playlist = t.derived.get(`${uploaded.id}/hls_360p/index.m3u8`);
    expect(playlist?.contentType).toBe("application/vnd.apple.mpegurl");
    for (const segment of parseMediaPlaylist(playlist?.body.toString("utf8") ?? "")) {
      expect(t.derived.get(`${uploaded.id}/hls_360p/${segment.uri}`)?.contentType).toBe(
        "video/iso.segment",
      );
    }
    expect(t.derived.get(`${uploaded.id}/hls_360p/init.mp4`)?.contentType).toBe("video/mp4");

    // The master grows one rendition at a time, 720p first, the copied original next.
    expect(masters.map(kindsOf)).toEqual([
      ["hls_720p"],
      ["hls_720p", "hls_original"],
      ["hls_720p", "hls_original", "hls_360p"],
      ["hls_720p", "hls_original", "hls_360p", "hls_1080p"],
    ]);
    expect(t.derived.get(`${uploaded.id}/hls_master`)?.body.toString("utf8")).toBe(masters.at(-1));

    // Progress: from 0 to 100, never back, playable once 720p is listed.
    const percents = progress.map((p) => p.percent);
    expect(percents[0]).toBe(0);
    expect(percents.at(-1)).toBe(100);
    expect(percents).toEqual([...percents].sort((a, b) => a - b));
    expect(progress.find((p) => p.current === "hls_720p")?.playable).toBe(false);
    expect(progress.find((p) => p.current === "hls_original")?.playable).toBe(true);
    expect(progress.at(-1)).toEqual({ percent: 100, current: null, playable: true });
    // The original is only read.
    expect(t.originals.get(uploaded.originalKey)?.length).toBe(row?.sizeBytes);
  });

  it("transcodes a rotated HEVC upright, and its original too", async () => {
    const uploaded = await addVideo({
      width: 1280,
      height: 720,
      codec: "hevc",
      rotation: 90,
      container: "mov",
    });
    await runMediaJob(deps, job(uploaded.id));
    expect(await mediaRow(uploaded.id)).toMatchObject({
      status: "ready",
      width: 720,
      height: 1280,
    });
    const variants = await variantsOf(uploaded.id);
    expect(variants.get("hls_original")).toMatchObject({ width: 720, height: 1280 });
    expect(variants.get("poster")).toMatchObject({ width: 720, height: 1280 });
    expect(variants.has("hls_1080p")).toBe(false);
    expect(kindsOf(masters.at(-1))).toEqual(["hls_720p", "hls_360p", "hls_original"]);
  });

  it("only keeps the original for a source under 360p, never upscaled", async () => {
    const uploaded = await addVideo({ width: 320, height: 240, audio: "none" });
    await runMediaJob(deps, job(uploaded.id));
    const master = parseMasterPlaylist(masters.at(-1) ?? "");
    expect(master).toEqual([
      expect.objectContaining({ kind: "hls_original", width: 320, height: 240 }),
    ]);
    // Silent: no audio codec announced.
    expect(master[0]?.codecs).toMatch(/^avc1\.[0-9a-f]{6}$/);
  });

  it("resumes after a failure without encoding again what the master already lists", async () => {
    const uploaded = await addVideo({ width: 1280, height: 720 });
    const { storage } = deps;
    let fail = true;
    const flaky: MediaJobDeps = {
      ...deps,
      storage: {
        ...storage,
        putDerivedFile: (key, path, contentType) => {
          if (fail && key.includes("/hls_original/")) throw new Error("S3 is down");
          return storage.putDerivedFile(key, path, contentType);
        },
      },
    };
    await expect(runMediaJob(flaky, job(uploaded.id, 0))).rejects.toThrow("S3 is down");
    expect(await mediaRow(uploaded.id)).toMatchObject({ status: "processing", error: null });
    expect(kindsOf(masters.at(-1))).toEqual(["hls_720p"]);

    fail = false;
    const encoded: string[] = [];
    await runMediaJob(flaky, job(uploaded.id, 1), {
      onProgress: (p) => {
        if (p.current && !encoded.includes(p.current)) encoded.push(p.current);
        return Promise.resolve();
      },
    });
    expect(encoded).toEqual(["hls_original", "hls_360p"]);
    expect(await mediaRow(uploaded.id)).toMatchObject({ status: "ready" });
    expect(kindsOf(masters.at(-1))).toEqual(["hls_720p", "hls_original", "hls_360p"]);
  });

  it("is idempotent once done: a second run rewrites the same rows", async () => {
    const uploaded = await addVideo({ width: 640, height: 360 });
    await runMediaJob(deps, job(uploaded.id));
    const first = { row: await mediaRow(uploaded.id), variants: await variantsOf(uploaded.id) };
    await expect(runMediaJob(deps, job(uploaded.id))).resolves.toBe("ready");
    expect(await mediaRow(uploaded.id)).toEqual(first.row);
    expect(await variantsOf(uploaded.id)).toEqual(first.variants);
  });

  it("fails at once on a file that is not a video", async () => {
    const uploaded = await t.addUploaded(
      { name: "broken.mp4", bytes: Buffer.from("not a video") },
      { type: "video", mime: "video/mp4" },
    );
    await expect(runMediaJob(deps, job(uploaded.id))).rejects.toBeInstanceOf(UnrecoverableError);
    expect(await mediaRow(uploaded.id)).toMatchObject({
      status: "error",
      error: MEDIA_ERROR_MESSAGES.unreadableVideo,
    });
  });

  it("names the video in the message of its last failed attempt", async () => {
    const uploaded = await addVideo({ width: 640, height: 360 });
    t.originals.delete(uploaded.originalKey);
    await expect(runMediaJob(deps, job(uploaded.id, 2))).rejects.toThrow(/Original not found/);
    expect((await mediaRow(uploaded.id))?.error).toBe(MEDIA_ERROR_MESSAGES.missing);

    const other = await addVideo({ width: 640, height: 360 }, "other.mp4");
    const broken: MediaJobDeps = { ...deps, video: { ...tools, ffmpeg: "/nonexistent/ffmpeg" } };
    await expect(runMediaJob(broken, job(other.id, 2))).rejects.toThrow();
    expect((await mediaRow(other.id))?.error).toBe(MEDIA_ERROR_MESSAGES.failedVideo);
  });

  it("marks nothing when the worker stops the job", async () => {
    const uploaded = await addVideo({ width: 1920, height: 1080, seconds: 20, fps: 30 });
    const controller = new AbortController();
    const running = runMediaJob(deps, job(uploaded.id, 2), {
      signal: controller.signal,
      onProgress: (p) => {
        if (p.current) controller.abort(new Error("Worker shutting down"));
        return Promise.resolve();
      },
    });
    await expect(running).rejects.toThrow("Worker shutting down");
    expect(await mediaRow(uploaded.id)).toMatchObject({ status: "processing", error: null });
  });

  it("leaves videos to the video queue's worker", async () => {
    const uploaded = await addVideo({ width: 640, height: 360 });
    await expect(runMediaJob(t.deps, job(uploaded.id))).resolves.toBe("skipped");
    expect((await mediaRow(uploaded.id))?.status).toBe("pending");
  });
});
