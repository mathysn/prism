import { access, readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { FfmpegError } from "./errors";
import { type FfmpegPaths, run, runFfmpeg } from "./ffmpeg";
import type { Rendition } from "./ladder";
import {
  KEYFRAME_SECONDS,
  type MasterEntry,
  RENDITION_INIT,
  RENDITION_PLAYLIST,
  SEGMENT_SECONDS,
  avc1Codec,
  measureBandwidth,
  mp4aCodec,
  parseMediaPlaylist,
} from "./playlist";
import type { VideoProbe } from "./probe";

export type H264Encoder = "h264_nvenc" | "libx264";

/** ffmpeg as the worker found it at start. */
export interface VideoTools extends FfmpegPaths {
  encoder: H264Encoder;
  /** zscale and tonemap are built in: HDR sources are tone mapped to SDR. */
  toneMap: boolean;
}

/**
 * Looks at ffmpeg once, at start: the H.264 encoder (NVENC when asked, or in
 * `auto` when a one-frame test encode succeeds, which needs the GPU and its
 * driver, not only an ffmpeg built with it), and the HDR filters.
 */
export async function detectVideoTools(
  paths: FfmpegPaths,
  preference: "auto" | H264Encoder,
): Promise<VideoTools> {
  const filters = await run(paths.ffmpeg, ["-hide_banner", "-filters"]);
  await run(paths.ffprobe, ["-version"]);
  const toneMap = filters.includes(" zscale ") && filters.includes(" tonemap ");
  let encoder: H264Encoder = preference === "auto" ? "libx264" : preference;
  if (preference === "auto") {
    try {
      await runFfmpeg(paths.ffmpeg, [
        "-f",
        "lavfi",
        "-i",
        "color=c=black:s=256x256:d=0.1",
        "-frames:v",
        "1",
        "-c:v",
        "h264_nvenc",
        "-f",
        "null",
        "-",
      ]);
      encoder = "h264_nvenc";
    } catch (error) {
      if (!(error instanceof FfmpegError)) throw error;
    }
  }
  return { ...paths, encoder, toneMap };
}

/** HDR (PQ, HLG) to SDR BT.709: linear light, Hable curve, back to 8-bit 4:2:0. */
const TONE_MAP_FILTERS = [
  "zscale=t=linear:npl=100",
  "format=gbrpf32le",
  "zscale=p=bt709",
  "tonemap=tonemap=hable:desat=0",
  "zscale=t=bt709:m=bt709:r=tv",
];

/**
 * Picture filters of a transcode, after ffmpeg's own rotation: frame rate,
 * size, then the tone map (cheaper on fewer pixels), always ending in 8-bit
 * 4:2:0, the only format every H.264 decoder reads.
 */
export function videoFilters(rendition: Rendition, probe: VideoProbe, tools: VideoTools): string {
  const filters: string[] = [];
  if (rendition.fps !== null) filters.push(`fps=${String(rendition.fps)}`);
  if (rendition.width !== probe.width || rendition.height !== probe.height) {
    filters.push(`scale=${String(rendition.width)}:${String(rendition.height)}:flags=bicubic`);
  }
  if (probe.video.hdr && tools.toneMap) filters.push(...TONE_MAP_FILTERS);
  filters.push("format=yuv420p");
  return filters.join(",");
}

function videoEncoderArgs(rendition: Rendition, encoder: H264Encoder): string[] {
  const vbv = [
    "-maxrate",
    `${String(rendition.maxKbps)}k`,
    "-bufsize",
    `${String(rendition.maxKbps * 2)}k`,
  ];
  // Keyframes at the same instants in every rendition, so players can switch.
  const keyframes = ["-force_key_frames", `expr:gte(t,n_forced*${String(KEYFRAME_SECONDS)})`];
  if (encoder === "h264_nvenc") {
    return [
      ...["-c:v", "h264_nvenc", "-preset", "p5", "-tune", "hq", "-profile:v", "high"],
      ...["-rc", "vbr", "-cq", String(rendition.crf + 2), "-b:v", "0", ...vbv],
      ...["-no-scenecut", "1", "-forced-idr", "1", ...keyframes],
    ];
  }
  return [
    ...["-c:v", "libx264", "-preset", "veryfast", "-profile:v", "high"],
    ...["-crf", String(rendition.crf), ...vbv],
    ...["-sc_threshold", "0", ...keyframes],
  ];
}

function audioArgs(rendition: Rendition, probe: VideoProbe): string[] {
  if (!probe.audio) return ["-an"];
  if (rendition.mode === "copy") return ["-c:a", "copy"];
  const args = ["-c:a", "aac", "-b:a", `${String(rendition.audioKbps)}k`];
  // Stereo for every device; 5.1 is folded down.
  if ((probe.audio.channels ?? 2) > 2) args.push("-ac", "2");
  return args;
}

/**
 * ffmpeg arguments that write one rendition into `dir`: `index.m3u8`,
 * `init.mp4` and fMP4 segments of about 4 s, as a VOD playlist. Metadata and
 * chapters stay out (GPS, as for the photos' derivatives).
 */
export function renditionArgs(
  input: string,
  dir: string,
  rendition: Rendition,
  probe: VideoProbe,
  tools: VideoTools,
): string[] {
  const video =
    rendition.mode === "transcode"
      ? [
          "-vf",
          videoFilters(rendition, probe, tools),
          ...videoEncoderArgs(rendition, tools.encoder),
          ...(probe.video.hdr && tools.toneMap
            ? ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"]
            : []),
        ]
      : ["-c:v", "copy"];
  return [
    "-i",
    input,
    // `V`: the video itself, not a cover picture.
    ...["-map", "0:V:0", ...(probe.audio ? ["-map", "0:a:0"] : [])],
    ...["-map_metadata", "-1", "-map_chapters", "-1"],
    ...video,
    ...audioArgs(rendition, probe),
    ...["-f", "hls", "-hls_time", String(SEGMENT_SECONDS), "-hls_playlist_type", "vod"],
    ...["-hls_segment_type", "fmp4", "-hls_fmp4_init_filename", RENDITION_INIT],
    ...["-hls_segment_filename", join(dir, "seg_%05d.m4s")],
    ...["-hls_flags", "independent_segments"],
    join(dir, RENDITION_PLAYLIST),
  ];
}

export interface EncodedRendition {
  entry: MasterEntry;
  /** Every file of the rendition, the playlist last. */
  files: string[];
  sizeBytes: number;
}

/**
 * Encodes one rendition into `dir` and measures it for the master playlist.
 * `onProgress` receives the share done, 0 to 1.
 */
export async function encodeRendition(
  input: string,
  dir: string,
  rendition: Rendition,
  probe: VideoProbe,
  tools: VideoTools,
  options: { signal?: AbortSignal | undefined; onProgress?: (done: number) => void } = {},
): Promise<EncodedRendition> {
  const { onProgress } = options;
  await runFfmpeg(tools.ffmpeg, renditionArgs(input, dir, rendition, probe, tools), {
    signal: options.signal,
    onTime:
      onProgress &&
      ((seconds) => {
        onProgress(Math.min(1, seconds / probe.durationS));
      }),
  });
  onProgress?.(1);

  const init = await readFile(join(dir, RENDITION_INIT));
  const segments = await Promise.all(
    parseMediaPlaylist(await readFile(join(dir, RENDITION_PLAYLIST), "utf8")).map(
      async (segment) => ({ ...segment, bytes: (await stat(join(dir, segment.uri))).size }),
    ),
  );
  const video = avc1Codec(init);
  if (!video || segments.length === 0) {
    throw new Error(`Rendition ${rendition.kind} has no H.264 stream or no segment`);
  }
  const codecs = [video];
  if (probe.audio) {
    codecs.push(mp4aCodec(rendition.mode === "copy" ? probe.audio.profile : null));
  }
  const names = await readdir(dir);
  const files = [...names.filter((name) => name !== RENDITION_PLAYLIST).sort(), RENDITION_PLAYLIST];
  let sizeBytes = 0;
  for (const name of files) sizeBytes += (await stat(join(dir, name))).size;
  return {
    entry: {
      kind: rendition.kind,
      ...measureBandwidth(segments, init.length),
      codecs: codecs.join(","),
      width: rendition.width,
      height: rendition.height,
      frameRate: rendition.fps ?? probe.fps,
    },
    files,
    sizeBytes,
  };
}

/** Where the poster frame is taken: early, past a fade in, inside short clips. */
export function posterTime(durationS: number): number {
  return Math.min(1, durationS / 3);
}

/**
 * Extracts one upright frame of the video as a PNG at `output` (tone mapped
 * for an HDR source). Falls back to the first frame when the chosen instant
 * gives none (wrong duration in the file).
 */
export async function extractFrame(
  input: string,
  output: string,
  probe: VideoProbe,
  tools: VideoTools,
  signal?: AbortSignal,
): Promise<void> {
  const filters = probe.video.hdr && tools.toneMap ? [...TONE_MAP_FILTERS, "format=rgb24"] : [];
  const extract = (seconds: number) =>
    runFfmpeg(
      tools.ffmpeg,
      [
        ...["-ss", seconds.toFixed(3), "-i", input, "-map", "0:V:0", "-frames:v", "1"],
        ...(filters.length > 0 ? ["-vf", filters.join(",")] : []),
        ...["-f", "image2", "-c:v", "png", output],
      ],
      { signal },
    );
  await extract(posterTime(probe.durationS));
  try {
    await access(output);
  } catch {
    await extract(0);
  }
}
