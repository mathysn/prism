import { z } from "zod";
import type { ExifSummary } from "../photos/exif";
import { FfmpegError } from "./errors";
import { run } from "./ffmpeg";
import { UnreadableVideoError } from "./errors";

/** What the pipeline needs to know about a video, read by ffprobe. */
export interface VideoProbe {
  /** Seconds. */
  durationS: number;
  /** Displayed size: rotation applied (a portrait phone video is taller than wide). */
  width: number;
  height: number;
  /** Stored size, before rotation. */
  codedWidth: number;
  codedHeight: number;
  /** Rotation of the display matrix, 0, 90, 180 or 270. */
  rotation: number;
  /** Frames per second (average); null when ffprobe cannot tell. */
  fps: number | null;
  video: {
    codec: string;
    /** `High`, `Main`, `High 10`… null when unknown. */
    profile: string | null;
    /** H.264 `level_idc` (40 = 4.0); null when unknown. */
    level: number | null;
    pixFmt: string | null;
    /** HDR transfer (PQ or HLG): the renditions are tone mapped to SDR. */
    hdr: boolean;
  };
  /** Null for a silent video. */
  audio: { codec: string; profile: string | null; channels: number | null } | null;
  /** Bits per second of the whole file; null when unknown. */
  bitRate: number | null;
  /** Recording date, null when the file has none (or a nonsense one). */
  takenAt: Date | null;
  lat: number | null;
  lng: number | null;
  /** Kept in `media.exif` for the info panel (US-18): camera, codecs, frame rate. */
  summary: ExifSummary;
}

const tagsSchema = z.record(z.string(), z.unknown()).optional();

const streamSchema = z.object({
  codec_type: z.string().optional(),
  codec_name: z.string().optional(),
  profile: z.string().optional(),
  level: z.number().optional(),
  pix_fmt: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  avg_frame_rate: z.string().optional(),
  r_frame_rate: z.string().optional(),
  duration: z.string().optional(),
  color_transfer: z.string().optional(),
  channels: z.number().optional(),
  side_data_list: z.array(z.record(z.string(), z.unknown())).optional(),
  disposition: z.object({ attached_pic: z.number().optional() }).optional(),
  tags: tagsSchema,
});

export const ffprobeOutputSchema = z.object({
  streams: z.array(streamSchema).default([]),
  format: z
    .object({
      duration: z.string().optional(),
      bit_rate: z.string().optional(),
      format_name: z.string().optional(),
      tags: tagsSchema,
    })
    .optional(),
});
export type FfprobeOutput = z.infer<typeof ffprobeOutputSchema>;
type Stream = z.infer<typeof streamSchema>;

/** PQ (HDR10, Dolby Vision) and HLG (iPhone, Android): both need a tone map. */
const HDR_TRANSFERS = new Set(["smpte2084", "arib-std-b67"]);

function positive(value: string | number | undefined): number | null {
  const number = typeof value === "number" ? value : Number(value);
  return value !== undefined && Number.isFinite(number) && number > 0 ? number : null;
}

/** `30000/1001` → 29.97. */
function frameRate(value: string | undefined): number | null {
  const match = /^(\d+)\/(\d+)$/.exec(value ?? "");
  if (!match) return null;
  const rate = Number(match[1]) / Number(match[2]);
  return Number.isFinite(rate) && rate > 0 && rate <= 1000 ? rate : null;
}

/** Matroska writes the stream duration as a tag, `00:01:02.500000000`. */
function tagDuration(tags: Record<string, unknown> | undefined): number | null {
  const raw = tags?.DURATION ?? tags?.duration;
  const match = typeof raw === "string" ? /^(\d+):(\d{2}):(\d{2}(?:\.\d+)?)$/.exec(raw) : null;
  if (!match) return null;
  return positive(Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]));
}

function rotationOf(stream: Stream): number {
  const fromMatrix = stream.side_data_list
    ?.map((data) => data.rotation)
    .find((value) => typeof value === "number");
  const raw = typeof fromMatrix === "number" ? fromMatrix : Number(stream.tags?.rotate ?? 0);
  if (!Number.isFinite(raw)) return 0;
  const quarter = Math.round(raw / 90) * 90;
  return ((quarter % 360) + 360) % 360;
}

function tag(tags: Record<string, unknown> | undefined, ...names: string[]): string | undefined {
  for (const name of names) {
    const value = tags?.[name];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

/** A plausible recording date: after QuickTime's and Unix's zero dates, before tomorrow. */
function plausible(date: Date, now: Date): Date | null {
  const time = date.getTime();
  return Number.isFinite(time) &&
    date.getUTCFullYear() > 1970 &&
    time <= now.getTime() + 24 * 3600 * 1000
    ? date
    : null;
}

/**
 * Recording date. Apple's `creationdate` carries the local offset
 * (`2024-07-14T18:32:05+0200`) and wins; `creation_time` is UTC.
 */
function recordingDate(tags: Record<string, unknown> | undefined, now: Date): Date | null {
  const apple = tag(tags, "com.apple.quicktime.creationdate");
  const withOffset = apple?.replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
  if (withOffset) {
    const date = plausible(new Date(withOffset), now);
    if (date) return date;
  }
  const utc = tag(tags, "creation_time");
  return utc ? plausible(new Date(utc), now) : null;
}

/** ISO 6709 position, `+48.8584+002.2945+035.000/`, written by phones. */
function location(tags: Record<string, unknown> | undefined): { lat: number; lng: number } | null {
  const raw = tag(
    tags,
    "com.apple.quicktime.location.ISO6709",
    "location",
    "location-eng",
    "com.android.location",
  );
  const match = raw ? /^([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)/.exec(raw) : null;
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null;
  return { lat, lng };
}

/**
 * Reads ffprobe's JSON (`-show_format -show_streams`). Throws
 * `UnreadableVideoError` when there is no video stream to play: an audio file,
 * or a file ffprobe does not understand.
 */
export function parseProbe(output: unknown, now = new Date()): VideoProbe {
  const parsed = ffprobeOutputSchema.safeParse(output);
  if (!parsed.success) throw new UnreadableVideoError(parsed.error);
  const { streams, format } = parsed.data;
  // Cover art (MP4, MKV) is a still picture, not the video.
  const video = streams.find(
    (stream) => stream.codec_type === "video" && stream.disposition?.attached_pic !== 1,
  );
  const codedWidth = positive(video?.width);
  const codedHeight = positive(video?.height);
  if (!video?.codec_name || !codedWidth || !codedHeight) {
    throw new UnreadableVideoError("no video stream");
  }
  const audio = streams.find((stream) => stream.codec_type === "audio" && stream.codec_name);
  const durationS =
    positive(format?.duration) ?? positive(video.duration) ?? tagDuration(video.tags);
  if (!durationS) throw new UnreadableVideoError("unknown duration");

  const rotation = rotationOf(video);
  const quarterTurn = rotation === 90 || rotation === 270;
  const fps = frameRate(video.avg_frame_rate) ?? frameRate(video.r_frame_rate);
  const tags = { ...video.tags, ...format?.tags };
  const position = location(format?.tags);

  const summary: ExifSummary = {};
  const make = tag(format?.tags, "com.apple.quicktime.make", "com.android.manufacturer", "make");
  const model = tag(format?.tags, "com.apple.quicktime.model", "com.android.model", "model");
  const software = tag(format?.tags, "com.apple.quicktime.software");
  if (make) summary.Make = make;
  if (model) summary.Model = model;
  if (software) summary.Software = software;
  summary.VideoCodec = video.codec_name;
  if (video.profile) summary.VideoProfile = video.profile;
  if (fps) summary.FrameRate = Math.round(fps * 1000) / 1000;
  if (audio?.codec_name) summary.AudioCodec = audio.codec_name;
  const bitRate = positive(format?.bit_rate);
  if (bitRate) summary.BitRate = Math.round(bitRate);
  if (rotation !== 0) summary.Rotation = rotation;
  if (video.color_transfer && HDR_TRANSFERS.has(video.color_transfer))
    summary.Hdr = video.color_transfer;

  return {
    durationS,
    width: quarterTurn ? codedHeight : codedWidth,
    height: quarterTurn ? codedWidth : codedHeight,
    codedWidth,
    codedHeight,
    rotation,
    fps,
    video: {
      codec: video.codec_name,
      profile: video.profile ?? null,
      level: positive(video.level),
      pixFmt: video.pix_fmt ?? null,
      hdr: video.color_transfer !== undefined && HDR_TRANSFERS.has(video.color_transfer),
    },
    audio: audio?.codec_name
      ? {
          codec: audio.codec_name,
          profile: audio.profile ?? null,
          channels: positive(audio.channels),
        }
      : null,
    bitRate,
    takenAt: recordingDate(tags, now),
    lat: position?.lat ?? null,
    lng: position?.lng ?? null,
    summary,
  };
}

/** Probes a local video file. Throws `UnreadableVideoError` when ffprobe cannot read it. */
export async function probeVideo(ffprobe: string, path: string): Promise<VideoProbe> {
  let stdout: string;
  try {
    stdout = await run(ffprobe, [
      "-v",
      "error",
      "-print_format",
      "json",
      "-show_format",
      "-show_streams",
      path,
    ]);
  } catch (error) {
    // ffprobe found no stream it can read: the file itself is at fault.
    if (error instanceof FfmpegError) throw new UnreadableVideoError(error);
    throw error;
  }
  let json: unknown;
  try {
    json = JSON.parse(stdout);
  } catch (error) {
    throw new UnreadableVideoError(error);
  }
  return parseProbe(json);
}
