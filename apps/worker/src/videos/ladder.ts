import type { VariantKind } from "@prism/shared";
import type { VideoProbe } from "./probe";

/** HLS renditions of a video: the quality steps and the original. */
export const RENDITION_KINDS = [
  "hls_360p",
  "hls_720p",
  "hls_1080p",
  "hls_original",
] as const satisfies readonly VariantKind[];
export type RenditionKind = (typeof RENDITION_KINDS)[number];

export function isRenditionKind(value: string): value is RenditionKind {
  return (RENDITION_KINDS as readonly string[]).includes(value);
}

/**
 * How a rendition is made. `copy`: the source's H.264 and AAC are cut into
 * segments as they are (remux, not a single pixel changed). `copy_video`: the
 * picture is copied, the sound converted to AAC. `transcode`: H.264 + AAC.
 */
export type RenditionMode = "copy" | "copy_video" | "transcode";

export interface Rendition {
  kind: RenditionKind;
  mode: RenditionMode;
  /** Displayed size of the output, even numbers. */
  width: number;
  height: number;
  /** Frames per second of the output; null keeps the source's. */
  fps: number | null;
  /** Transcode only: constant quality, capped by `maxKbps` (VBV, buffer twice as big). */
  crf: number;
  maxKbps: number;
  audioKbps: number;
  /** Relative cost, for the progress of the whole job. */
  weight: number;
}

interface Step {
  kind: Exclude<RenditionKind, "hls_original">;
  /** Short side, in pixels: a portrait 1080 × 1920 video is 1080p. */
  short: number;
  crf: number;
  /** Ceiling at 30 fps; 1.5 times more above. */
  maxKbps: number;
  audioKbps: number;
}

/** The quality ladder (spec F6), cheapest first. */
export const STEPS: readonly Step[] = [
  { kind: "hls_360p", short: 360, crf: 23, maxKbps: 1_000, audioKbps: 96 },
  { kind: "hls_720p", short: 720, crf: 22, maxKbps: 3_500, audioKbps: 128 },
  { kind: "hls_1080p", short: 1080, crf: 21, maxKbps: 7_000, audioKbps: 128 },
];

/** The step made first, so the video can be played as soon as possible (spec, « Traitements »). */
const FIRST_STEP = "hls_720p";
/** The steps stop at 60 fps: 120 or 240 fps slow motion is not watched at that rate. */
const MAX_STEP_FPS = 60;
/** The original transcoded: close to the source, about 0.15 bit per pixel at its frame rate. */
const ORIGINAL_CRF = 19;
const ORIGINAL_BITS_PER_PIXEL = 0.15;
const ORIGINAL_AUDIO_KBPS = 192;
/** Copying costs next to nothing compared to encoding. */
const COPY_WEIGHT = 0.05;
/** Decoding the source, paid by every transcode. */
const DECODE_WEIGHT = 0.25;

/** Profiles every browser decodes, Safari iOS included: 8-bit 4:2:0 only. */
const PLAYABLE_H264_PROFILES = new Set(["Baseline", "Constrained Baseline", "Main", "High"]);
const PLAYABLE_PIXEL_FORMATS = new Set(["yuv420p", "yuvj420p"]);

const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);

/** Can the source's picture go into the HLS segments as it is? */
export function videoIsCopyable(probe: VideoProbe): boolean {
  const { video } = probe;
  return (
    video.codec === "h264" &&
    video.profile !== null &&
    PLAYABLE_H264_PROFILES.has(video.profile) &&
    video.pixFmt !== null &&
    PLAYABLE_PIXEL_FORMATS.has(video.pixFmt) &&
    !video.hdr &&
    // A copied stream keeps its display matrix, which players do not all honour.
    probe.rotation === 0
  );
}

function audioIsCopyable(probe: VideoProbe): boolean {
  return probe.audio === null || probe.audio.codec === "aac";
}

function originalRendition(probe: VideoProbe): Rendition {
  const pixels = probe.width * probe.height;
  const fps = probe.fps ?? 30;
  const mode: RenditionMode = !videoIsCopyable(probe)
    ? "transcode"
    : audioIsCopyable(probe)
      ? "copy"
      : "copy_video";
  const copied = mode !== "transcode";
  return {
    kind: "hls_original",
    mode,
    // A copied picture keeps its size; an encoded one needs even sides.
    width: copied ? probe.width : even(probe.width),
    height: copied ? probe.height : even(probe.height),
    fps: null,
    crf: ORIGINAL_CRF,
    maxKbps: Math.max(2_000, Math.round((pixels * fps * ORIGINAL_BITS_PER_PIXEL) / 1000)),
    audioKbps: ORIGINAL_AUDIO_KBPS,
    weight: mode === "transcode" ? pixels * (1 + DECODE_WEIGHT) : pixels * COPY_WEIGHT,
  };
}

function stepRendition(step: Step, probe: VideoProbe): Rendition {
  const scale = step.short / Math.min(probe.width, probe.height);
  const fast = (probe.fps ?? 30) > 31;
  const width = even(probe.width * scale);
  const height = even(probe.height * scale);
  return {
    kind: step.kind,
    mode: "transcode",
    width,
    height,
    fps: probe.fps !== null && probe.fps > MAX_STEP_FPS ? MAX_STEP_FPS : null,
    crf: step.crf,
    maxKbps: Math.round(step.maxKbps * (fast ? 1.5 : 1)),
    audioKbps: step.audioKbps,
    weight: width * height + probe.width * probe.height * DECODE_WEIGHT,
  };
}

/**
 * The renditions of a video, in the order they are made: 720p first (or the
 * highest step the source reaches, or the original for a source under 360p),
 * then the original if it is only copied, then the other steps from the
 * smallest, then the original if it must be transcoded. A step is made only if
 * the source is at least that big: never upscaled.
 */
export function planRenditions(probe: VideoProbe): Rendition[] {
  const short = Math.min(probe.width, probe.height);
  const steps = STEPS.filter((step) => step.short <= short).map((step) =>
    stepRendition(step, probe),
  );
  const original = originalRendition(probe);
  const first =
    steps.find((rendition) => rendition.kind === FIRST_STEP) ?? steps.at(-1) ?? original;
  const others = steps.filter((rendition) => rendition !== first);
  const plan = [first];
  if (original !== first && original.mode !== "transcode") plan.push(original);
  plan.push(...others);
  if (original !== first && original.mode === "transcode") plan.push(original);
  return plan;
}
