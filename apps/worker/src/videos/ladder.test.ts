import { describe, expect, it } from "vitest";
import { planRenditions, videoIsCopyable } from "./ladder";
import type { VideoProbe } from "./probe";

function probe(
  overrides: Partial<Omit<VideoProbe, "video">> & { video?: Partial<VideoProbe["video"]> } = {},
): VideoProbe {
  const { video, ...rest } = overrides;
  const base: VideoProbe = {
    durationS: 10,
    width: 1920,
    height: 1080,
    codedWidth: 1920,
    codedHeight: 1080,
    rotation: 0,
    fps: 30,
    video: { codec: "h264", profile: "High", level: 40, pixFmt: "yuv420p", hdr: false },
    audio: { codec: "aac", profile: "LC", channels: 2 },
    bitRate: 12_000_000,
    takenAt: null,
    lat: null,
    lng: null,
    summary: {},
  };
  return { ...base, ...rest, video: { ...base.video, ...video } };
}

const steps = (p: VideoProbe) =>
  planRenditions(p).map((r) => `${r.kind} ${r.mode} ${String(r.width)}x${String(r.height)}`);

describe("planRenditions", () => {
  it("makes 720p first, copies an H.264/AAC original next, then the other steps", () => {
    expect(steps(probe())).toEqual([
      "hls_720p transcode 1280x720",
      "hls_original copy 1920x1080",
      "hls_360p transcode 640x360",
      "hls_1080p transcode 1920x1080",
    ]);
  });

  it("transcodes a 4K HEVC original last, at its own size", () => {
    const uhd = probe({ width: 3840, height: 2160, video: { codec: "hevc", profile: "Main 10" } });
    expect(steps(uhd)).toEqual([
      "hls_720p transcode 1280x720",
      "hls_360p transcode 640x360",
      "hls_1080p transcode 1920x1080",
      "hls_original transcode 3840x2160",
    ]);
  });

  it("measures the steps on the short side: a portrait 1080p stays 1080 × 1920", () => {
    expect(steps(probe({ width: 1080, height: 1920, rotation: 90 }))).toEqual([
      "hls_720p transcode 720x1280",
      "hls_360p transcode 360x640",
      "hls_1080p transcode 1080x1920",
      // Rotated by its display matrix: encoded upright rather than copied.
      "hls_original transcode 1080x1920",
    ]);
  });

  it("never upscales: below 720p the highest step comes first, below 360p only the original", () => {
    expect(steps(probe({ width: 640, height: 480 }))).toEqual([
      "hls_360p transcode 480x360",
      "hls_original copy 640x480",
    ]);
    expect(steps(probe({ width: 320, height: 240 }))).toEqual(["hls_original copy 320x240"]);
    expect(steps(probe({ width: 320, height: 240, video: { codec: "mpeg4" } }))).toEqual([
      "hls_original transcode 320x240",
    ]);
  });

  it("keeps a 720p source's own size for its 720p step", () => {
    expect(steps(probe({ width: 1280, height: 720 }))[0]).toBe("hls_720p transcode 1280x720");
  });

  it("copies the picture and converts the sound when only the audio is not AAC", () => {
    const pcm = probe({ audio: { codec: "pcm_s16le", profile: null, channels: 2 } });
    expect(planRenditions(pcm).find((r) => r.kind === "hls_original")?.mode).toBe("copy_video");
    const silent = probe({ audio: null });
    expect(planRenditions(silent).find((r) => r.kind === "hls_original")?.mode).toBe("copy");
  });

  it("keeps even sides when it transcodes an odd-sized original", () => {
    const odd = planRenditions(probe({ width: 853, height: 479, video: { codec: "vp9" } }));
    expect(odd.find((r) => r.kind === "hls_original")).toMatchObject({ width: 854, height: 480 });
    expect(odd.find((r) => r.kind === "hls_360p")).toMatchObject({ width: 642, height: 360 });
  });

  it("caps the steps at 60 fps and gives fast videos more bits", () => {
    const [first] = planRenditions(probe({ fps: 120 }));
    expect(first).toMatchObject({ kind: "hls_720p", fps: 60, maxKbps: 5_250 });
    expect(planRenditions(probe())[0]).toMatchObject({ fps: null, maxKbps: 3_500 });
  });

  it("weighs a copy far below an encode", () => {
    const [step, original] = planRenditions(probe());
    expect(original?.mode).toBe("copy");
    expect(original?.weight ?? 0).toBeLessThan((step?.weight ?? 0) / 5);
  });
});

describe("videoIsCopyable", () => {
  it("copies 8-bit 4:2:0 H.264 only, upright and SDR", () => {
    expect(videoIsCopyable(probe())).toBe(true);
    expect(videoIsCopyable(probe({ video: { profile: "Constrained Baseline" } }))).toBe(true);
    expect(videoIsCopyable(probe({ video: { profile: "High 10", pixFmt: "yuv420p10le" } }))).toBe(
      false,
    );
    expect(videoIsCopyable(probe({ video: { pixFmt: "yuv422p" } }))).toBe(false);
    expect(videoIsCopyable(probe({ video: { hdr: true } }))).toBe(false);
    expect(videoIsCopyable(probe({ rotation: 180 }))).toBe(false);
    expect(videoIsCopyable(probe({ video: { codec: "hevc", profile: "Main" } }))).toBe(false);
  });
});
