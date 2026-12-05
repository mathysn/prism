import { type RenditionKind, isRenditionKind } from "./ladder";

/** File names inside a rendition's folder, `{mediaId}/{kind}/`. */
export const RENDITION_PLAYLIST = "index.m3u8";
export const RENDITION_INIT = "init.mp4";
/** Target length of a segment, in seconds; keyframes every 2 s keep the steps aligned. */
export const SEGMENT_SECONDS = 4;
export const KEYFRAME_SECONDS = 2;

export const HLS_MIME = "application/vnd.apple.mpegurl";

/** Content type of a file written by the HLS muxer. */
export function hlsContentType(name: string): string {
  if (name.endsWith(".m3u8")) return HLS_MIME;
  if (name.endsWith(".m4s")) return "video/iso.segment";
  return "video/mp4";
}

/** A rendition as the master playlist lists it. */
export interface MasterEntry {
  kind: RenditionKind;
  /** Peak bits per second of a segment (HLS `BANDWIDTH`). */
  bandwidth: number;
  averageBandwidth: number;
  /** RFC 6381 codecs, `avc1.64001f,mp4a.40.2`. */
  codecs: string;
  width: number;
  height: number;
  frameRate: number | null;
}

/** URI of a rendition's playlist, relative to the master (`{mediaId}/hls_master`). */
export function renditionUri(kind: RenditionKind): string {
  return `${kind}/${RENDITION_PLAYLIST}`;
}

/**
 * The H.264 codec string of a rendition (`avc1.64001f`: High, level 3.1),
 * read from the `avcC` box of its init segment.
 */
export function avc1Codec(init: Buffer): string | null {
  const box = init.indexOf("avcC", 0, "latin1");
  // Box type, then version (1), profile_idc, constraint flags, level_idc.
  const record = init.subarray(box + 4, box + 8);
  if (box < 0 || record.length < 4 || record[0] !== 1) return null;
  return `avc1.${Buffer.from(record.subarray(1, 4)).toString("hex")}`;
}

/** AAC object type for `mp4a.40.N`: LC by default, what the encoder writes. */
export function mp4aCodec(profile: string | null): string {
  if (profile === "HE-AACv2") return "mp4a.40.29";
  if (profile === "HE-AAC") return "mp4a.40.5";
  return "mp4a.40.2";
}

export interface Segment {
  uri: string;
  duration: number;
}

/** Segments of a media playlist, in order. */
export function parseMediaPlaylist(text: string): Segment[] {
  const segments: Segment[] = [];
  let duration: number | null = null;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const extinf = /^#EXTINF:([\d.]+)/.exec(line);
    if (extinf) duration = Number(extinf[1]);
    else if (line !== "" && !line.startsWith("#") && duration !== null) {
      segments.push({ uri: line, duration });
      duration = null;
    }
  }
  return segments;
}

/** A segment this short (the last one, often) says little about the peak rate. */
const MIN_PEAK_SECONDS = 1;

/**
 * `BANDWIDTH` (peak) and `AVERAGE-BANDWIDTH` of a rendition from the size of
 * its segments, init segment included in the average.
 */
export function measureBandwidth(
  segments: (Segment & { bytes: number })[],
  initBytes: number,
): { bandwidth: number; averageBandwidth: number } {
  const total = segments.reduce((sum, segment) => sum + segment.duration, 0);
  const bytes = segments.reduce((sum, segment) => sum + segment.bytes, initBytes);
  const averageBandwidth = total > 0 ? Math.ceil((bytes * 8) / total) : 0;
  const long = segments.filter((segment) => segment.duration >= MIN_PEAK_SECONDS);
  const peak = Math.max(
    averageBandwidth,
    ...(long.length > 0 ? long : segments).map((segment) =>
      segment.duration > 0 ? Math.ceil((segment.bytes * 8) / segment.duration) : 0,
    ),
  );
  return { bandwidth: peak, averageBandwidth };
}

/**
 * The master playlist, renditions in the given order: players start with the
 * first one listed (Safari) or pick by bandwidth (hls.js).
 */
export function buildMasterPlaylist(entries: MasterEntry[]): string {
  const lines = ["#EXTM3U", "#EXT-X-VERSION:7", "#EXT-X-INDEPENDENT-SEGMENTS"];
  for (const entry of entries) {
    const attributes = [
      `BANDWIDTH=${String(entry.bandwidth)}`,
      `AVERAGE-BANDWIDTH=${String(entry.averageBandwidth)}`,
      `CODECS="${entry.codecs}"`,
      `RESOLUTION=${String(entry.width)}x${String(entry.height)}`,
    ];
    if (entry.frameRate !== null) attributes.push(`FRAME-RATE=${entry.frameRate.toFixed(3)}`);
    lines.push(`#EXT-X-STREAM-INF:${attributes.join(",")}`, renditionUri(entry.kind));
  }
  return `${lines.join("\n")}\n`;
}

const RENDITION_URI = /^([a-z0-9_]+)\/index\.m3u8$/;

function attributesOf(line: string): Map<string, string> {
  const attributes = new Map<string, string>();
  for (const match of line.matchAll(/([A-Z-]+)=("[^"]*"|[^,]*)/g)) {
    const [, name, value] = match;
    if (name && value !== undefined) attributes.set(name, value.replace(/^"|"$/g, ""));
  }
  return attributes;
}

/**
 * Reads back a master playlist written by `buildMasterPlaylist`: a job that
 * resumes keeps the renditions already listed.
 */
export function parseMasterPlaylist(text: string): MasterEntry[] {
  const entries: MasterEntry[] = [];
  const lines = text.split("\n").map((line) => line.trim());
  lines.forEach((line, index) => {
    if (!line.startsWith("#EXT-X-STREAM-INF:")) return;
    const kind = RENDITION_URI.exec(lines[index + 1] ?? "")?.[1];
    const attributes = attributesOf(line.slice("#EXT-X-STREAM-INF:".length));
    const resolution = /^(\d+)x(\d+)$/.exec(attributes.get("RESOLUTION") ?? "");
    const bandwidth = Number(attributes.get("BANDWIDTH"));
    const codecs = attributes.get("CODECS");
    if (!kind || !isRenditionKind(kind) || !resolution || !Number.isFinite(bandwidth) || !codecs) {
      return;
    }
    const frameRate = Number(attributes.get("FRAME-RATE"));
    entries.push({
      kind,
      bandwidth,
      averageBandwidth: Number(attributes.get("AVERAGE-BANDWIDTH") ?? bandwidth),
      codecs,
      width: Number(resolution[1]),
      height: Number(resolution[2]),
      frameRate: Number.isFinite(frameRate) && frameRate > 0 ? frameRate : null,
    });
  });
  return entries;
}
