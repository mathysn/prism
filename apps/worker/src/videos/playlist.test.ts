import { describe, expect, it } from "vitest";
import {
  type MasterEntry,
  avc1Codec,
  buildMasterPlaylist,
  hlsContentType,
  measureBandwidth,
  mp4aCodec,
  parseMasterPlaylist,
  parseMediaPlaylist,
} from "./playlist";

const entries: MasterEntry[] = [
  {
    kind: "hls_720p",
    bandwidth: 3_200_000,
    averageBandwidth: 2_400_000,
    codecs: "avc1.64001f,mp4a.40.2",
    width: 1280,
    height: 720,
    frameRate: 29.97,
  },
  {
    kind: "hls_original",
    bandwidth: 15_000_000,
    averageBandwidth: 12_000_000,
    codecs: "avc1.640028",
    width: 1920,
    height: 1080,
    frameRate: null,
  },
];

describe("master playlist", () => {
  it("lists the renditions in order, with relative URIs", () => {
    expect(buildMasterPlaylist(entries)).toBe(
      [
        "#EXTM3U",
        "#EXT-X-VERSION:7",
        "#EXT-X-INDEPENDENT-SEGMENTS",
        '#EXT-X-STREAM-INF:BANDWIDTH=3200000,AVERAGE-BANDWIDTH=2400000,CODECS="avc1.64001f,mp4a.40.2",RESOLUTION=1280x720,FRAME-RATE=29.970',
        "hls_720p/index.m3u8",
        '#EXT-X-STREAM-INF:BANDWIDTH=15000000,AVERAGE-BANDWIDTH=12000000,CODECS="avc1.640028",RESOLUTION=1920x1080',
        "hls_original/index.m3u8",
        "",
      ].join("\n"),
    );
  });

  it("reads back what it wrote, and nothing else", () => {
    expect(parseMasterPlaylist(buildMasterPlaylist(entries))).toEqual(entries);
    expect(
      parseMasterPlaylist("#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nother/index.m3u8\n"),
    ).toEqual([]);
  });
});

describe("media playlist", () => {
  const playlist = [
    "#EXTM3U",
    "#EXT-X-VERSION:7",
    "#EXT-X-TARGETDURATION:4",
    '#EXT-X-MAP:URI="init.mp4"',
    "#EXTINF:4.000000,",
    "seg_00000.m4s",
    "#EXTINF:4.000000,",
    "seg_00001.m4s",
    "#EXTINF:0.200000,",
    "seg_00002.m4s",
    "#EXT-X-ENDLIST",
  ].join("\n");

  it("lists the segments with their duration", () => {
    expect(parseMediaPlaylist(playlist)).toEqual([
      { uri: "seg_00000.m4s", duration: 4 },
      { uri: "seg_00001.m4s", duration: 4 },
      { uri: "seg_00002.m4s", duration: 0.2 },
    ]);
  });

  it("takes the peak of the full segments, and the average with the init segment", () => {
    const segments = parseMediaPlaylist(playlist).map((segment, index) => ({
      ...segment,
      bytes: [1_000_000, 2_000_000, 400_000][index] ?? 0,
    }));
    expect(measureBandwidth(segments, 1_000)).toEqual({
      // 2 MB in 4 s; the 0.2 s tail (16 Mbit/s) is left out of the peak.
      bandwidth: 4_000_000,
      averageBandwidth: Math.ceil((3_401_000 * 8) / 8.2),
    });
  });
});

describe("codecs", () => {
  it("reads the H.264 profile and level of an init segment", () => {
    const avcC = Buffer.from([0, 0, 0, 0x2a, 0x61, 0x76, 0x63, 0x43, 1, 0x64, 0x00, 0x1f, 0xff]);
    expect(avc1Codec(Buffer.concat([Buffer.alloc(40), avcC]))).toBe("avc1.64001f");
    expect(avc1Codec(Buffer.alloc(40))).toBeNull();
  });

  it("names AAC by its profile", () => {
    expect(mp4aCodec(null)).toBe("mp4a.40.2");
    expect(mp4aCodec("LC")).toBe("mp4a.40.2");
    expect(mp4aCodec("HE-AAC")).toBe("mp4a.40.5");
  });

  it("serves each file with its type", () => {
    expect(hlsContentType("index.m3u8")).toBe("application/vnd.apple.mpegurl");
    expect(hlsContentType("seg_00001.m4s")).toBe("video/iso.segment");
    expect(hlsContentType("init.mp4")).toBe("video/mp4");
  });
});
