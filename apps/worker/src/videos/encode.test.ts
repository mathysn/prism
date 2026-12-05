import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type VideoTools,
  detectVideoTools,
  encodeRendition,
  extractFrame,
  renditionArgs,
  videoFilters,
} from "./encode";
import { run } from "./ffmpeg";
import { planRenditions } from "./ladder";
import { probeVideo } from "./probe";
import { makeVideo } from "./testing/make-video";

const paths = { ffmpeg: "ffmpeg", ffprobe: "ffprobe" };
let tools: VideoTools;
let dir: string;
beforeAll(async () => {
  tools = await detectVideoTools(paths, "libx264");
  dir = await mkdtemp(join(tmpdir(), "prism-encode-"));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function streamsOf(path: string) {
  const out = await run("ffprobe", [
    ...["-v", "error", "-print_format", "json", "-show_streams", path],
  ]);
  const parsed = JSON.parse(out) as { streams: Record<string, unknown>[] };
  return parsed.streams;
}

describe("detectVideoTools", () => {
  it("falls back to libx264 where NVENC does not answer, and finds the HDR filters", async () => {
    // This machine has no NVIDIA GPU (its ffmpeg is built with NVENC all the same).
    const detected = await detectVideoTools(paths, "auto");
    expect(detected).toMatchObject({ ...paths, encoder: "libx264", toneMap: true });
    expect(await detectVideoTools(paths, "h264_nvenc")).toMatchObject({ encoder: "h264_nvenc" });
  });

  it("fails when ffmpeg is missing", async () => {
    await expect(
      detectVideoTools({ ffmpeg: "/nonexistent/ffmpeg", ffprobe: "ffprobe" }, "auto"),
    ).rejects.toThrow();
  });
});

describe("renditionArgs", () => {
  it("encodes the steps with NVENC or libx264, keyframes every 2 s, no metadata", async () => {
    const probe = await probeVideo("ffprobe", await makeVideo({ width: 1280, height: 720 }));
    const [step] = planRenditions(probe);
    if (!step) throw new Error("no rendition");
    const x264 = renditionArgs("in.mp4", "out", step, probe, tools).join(" ");
    expect(x264).toContain("-c:v libx264 -preset veryfast -profile:v high -crf 22");
    expect(x264).toContain("-maxrate 3500k -bufsize 7000k");
    expect(x264).toContain("-force_key_frames expr:gte(t,n_forced*2)");
    expect(x264).toContain("-map_metadata -1");
    expect(x264).toContain("-hls_segment_type fmp4");
    const nvenc = renditionArgs("in.mp4", "out", step, probe, { ...tools, encoder: "h264_nvenc" });
    expect(nvenc.join(" ")).toContain("-c:v h264_nvenc");
    expect(nvenc.join(" ")).toContain("-forced-idr 1");
  });

  it("copies an H.264/AAC original as it is", async () => {
    const probe = await probeVideo("ffprobe", await makeVideo({ width: 1280, height: 720 }));
    const original = planRenditions(probe).find((r) => r.kind === "hls_original");
    if (!original) throw new Error("no original");
    const args = renditionArgs("in.mp4", "out", original, probe, tools).join(" ");
    expect(args).toContain("-c:v copy -c:a copy");
    expect(args).not.toContain("-vf");
  });

  it("tone maps HDR sources to 8-bit SDR", async () => {
    const probe = await probeVideo("ffprobe", await makeVideo({ width: 1280, height: 720 }));
    const [step] = planRenditions({ ...probe, video: { ...probe.video, hdr: true } });
    if (!step) throw new Error("no rendition");
    const hdr = { ...probe, video: { ...probe.video, hdr: true } };
    expect(videoFilters(step, hdr, tools)).toMatch(/tonemap=tonemap=hable.*format=yuv420p$/);
    expect(videoFilters(step, hdr, { ...tools, toneMap: false })).not.toContain("tonemap");
    expect(videoFilters(step, probe, tools)).toBe("format=yuv420p");
  });
});

describe("encodeRendition", () => {
  it("writes an fMP4 HLS rendition upright, at the step's size, and measures it", async () => {
    const path = await makeVideo({ width: 1280, height: 720, rotation: 90, seconds: 5 });
    const probe = await probeVideo("ffprobe", path);
    const step = planRenditions(probe).find((r) => r.kind === "hls_360p");
    if (!step) throw new Error("no 360p");
    const out = join(dir, "360p");
    await mkdir(out);
    const shares: number[] = [];
    const encoded = await encodeRendition(path, out, step, probe, tools, {
      onProgress: (share) => shares.push(share),
    });

    expect(encoded.files.at(-1)).toBe("index.m3u8");
    expect(encoded.files).toContain("init.mp4");
    expect(encoded.files.filter((name) => name.endsWith(".m4s")).length).toBeGreaterThanOrEqual(2);
    expect(encoded.entry).toMatchObject({
      kind: "hls_360p",
      width: 360,
      height: 640,
      frameRate: 10,
    });
    expect(encoded.entry.codecs).toMatch(/^avc1\.6400[0-9a-f]{2},mp4a\.40\.2$/);
    expect(encoded.entry.bandwidth).toBeGreaterThanOrEqual(encoded.entry.averageBandwidth);
    expect(shares.at(-1)).toBe(1);

    const playlist = await readFile(join(out, "index.m3u8"), "utf8");
    expect(playlist).toContain('#EXT-X-MAP:URI="init.mp4"');
    expect(playlist).toContain("#EXT-X-PLAYLIST-TYPE:VOD");
    const [video, audio] = await streamsOf(join(out, "index.m3u8"));
    expect(video).toMatchObject({
      codec_name: "h264",
      width: 360,
      height: 640,
      pix_fmt: "yuv420p",
    });
    expect(video?.side_data_list).toBeUndefined();
    expect(audio).toMatchObject({ codec_name: "aac" });
  });

  it("stops ffmpeg when asked", async () => {
    const path = await makeVideo({ width: 1920, height: 1080, seconds: 20, fps: 30 });
    const probe = await probeVideo("ffprobe", path);
    const step = planRenditions(probe).find((r) => r.kind === "hls_1080p");
    if (!step) throw new Error("no 1080p");
    const out = join(dir, "aborted");
    await mkdir(out);
    const controller = new AbortController();
    const encoding = encodeRendition(path, out, step, probe, tools, {
      signal: controller.signal,
      onProgress: () => {
        controller.abort(new Error("stop"));
      },
    });
    await expect(encoding).rejects.toThrow("stop");
  });
});

describe("extractFrame", () => {
  it("takes an upright frame", async () => {
    const path = await makeVideo({ width: 640, height: 360, rotation: 90, codec: "hevc" });
    const probe = await probeVideo("ffprobe", path);
    const output = join(dir, "frame.png");
    await extractFrame(path, output, probe, tools);
    expect(await sharp(output).metadata()).toMatchObject({ width: 360, height: 640 });
  });
});
