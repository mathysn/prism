import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { UnreadableVideoError } from "./errors";
import { parseProbe, probeVideo } from "./probe";
import { makeVideo } from "./testing/make-video";

const now = new Date("2026-12-05T12:00:00Z");

/** ffprobe's answer for an iPhone video in portrait, trimmed. */
const iphone = {
  streams: [
    {
      codec_type: "video",
      codec_name: "hevc",
      profile: "Main 10",
      pix_fmt: "yuv420p10le",
      width: 1920,
      height: 1080,
      avg_frame_rate: "30000/1001",
      color_transfer: "arib-std-b67",
      side_data_list: [{ side_data_type: "Display Matrix", rotation: -90 }],
      disposition: { attached_pic: 0 },
    },
    { codec_type: "audio", codec_name: "aac", profile: "LC", channels: 2 },
    { codec_type: "data", codec_name: "none" },
  ],
  format: {
    duration: "12.345000",
    bit_rate: "18000000",
    tags: {
      creation_time: "2024-07-14T16:32:05.000000Z",
      "com.apple.quicktime.creationdate": "2024-07-14T18:32:05+0200",
      "com.apple.quicktime.location.ISO6709": "+48.8584+002.2945+035.000/",
      "com.apple.quicktime.make": "Apple",
      "com.apple.quicktime.model": "iPhone 15",
    },
  },
};

describe("parseProbe", () => {
  it("reads an iPhone video: upright size, HDR, date with its offset, place, camera", () => {
    expect(parseProbe(iphone, now)).toMatchObject({
      durationS: 12.345,
      width: 1080,
      height: 1920,
      rotation: 270,
      fps: 29.97002997002997,
      video: { codec: "hevc", profile: "Main 10", pixFmt: "yuv420p10le", hdr: true },
      audio: { codec: "aac", profile: "LC", channels: 2 },
      bitRate: 18_000_000,
      takenAt: new Date("2024-07-14T16:32:05.000Z"),
      lat: 48.8584,
      lng: 2.2945,
      summary: {
        Make: "Apple",
        Model: "iPhone 15",
        VideoCodec: "hevc",
        VideoProfile: "Main 10",
        FrameRate: 29.97,
        AudioCodec: "aac",
        BitRate: 18_000_000,
        Rotation: 270,
        Hdr: "arib-std-b67",
      },
    });
  });

  it("falls back on the UTC creation time, and ignores zero dates and a 0,0 position", () => {
    const tags = { creation_time: "2023-01-02T03:04:05Z", location: "+00.0000+000.0000/" };
    const parsed = parseProbe({ ...iphone, format: { duration: "1", tags } }, now);
    expect(parsed).toMatchObject({ takenAt: new Date("2023-01-02T03:04:05Z"), lat: null });
    for (const zero of ["1904-01-01T00:00:00Z", "1970-01-01T00:00:00Z", "2030-01-01T00:00:00Z"]) {
      const withZero = { ...iphone, format: { duration: "1", tags: { creation_time: zero } } };
      expect(parseProbe(withZero, now).takenAt).toBeNull();
    }
  });

  it("reads the duration of a Matroska stream tag and skips cover art", () => {
    const mkv = {
      streams: [
        {
          codec_type: "video",
          codec_name: "mjpeg",
          width: 600,
          height: 600,
          disposition: { attached_pic: 1 },
        },
        {
          codec_type: "video",
          codec_name: "vp9",
          width: 1280,
          height: 720,
          r_frame_rate: "25/1",
          tags: { DURATION: "00:01:02.500000000" },
        },
      ],
      format: { format_name: "matroska,webm" },
    };
    expect(parseProbe(mkv, now)).toMatchObject({
      durationS: 62.5,
      width: 1280,
      video: { codec: "vp9" },
      audio: null,
      fps: 25,
    });
  });

  it("refuses a file with no video stream or no duration", () => {
    const audioOnly = { streams: [{ codec_type: "audio", codec_name: "mp3" }], format: {} };
    expect(() => parseProbe(audioOnly, now)).toThrow(UnreadableVideoError);
    const noDuration = { streams: [{ ...iphone.streams[0] }], format: {} };
    expect(() => parseProbe(noDuration, now)).toThrow(/unknown duration/);
    expect(() => parseProbe("nope", now)).toThrow(UnreadableVideoError);
  });
});

describe("probeVideo", () => {
  it("probes a real file with ffprobe", async () => {
    const path = await makeVideo({
      width: 640,
      height: 360,
      container: "mov",
      tags: { "com.apple.quicktime.creationdate": "2025-03-02T09:15:00+0100" },
    });
    expect(await probeVideo("ffprobe", path)).toMatchObject({
      width: 640,
      height: 360,
      durationS: 2,
      fps: 10,
      video: { codec: "h264", pixFmt: "yuv420p", hdr: false },
      audio: { codec: "aac" },
      takenAt: new Date("2025-03-02T08:15:00Z"),
    });
  });

  it("calls a file ffprobe cannot read unreadable", async () => {
    const path = join(tmpdir(), `not-a-video-${String(Date.now())}.mp4`);
    await writeFile(path, "this is not a video");
    await expect(probeVideo("ffprobe", path)).rejects.toBeInstanceOf(UnreadableVideoError);
  });
});
