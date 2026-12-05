import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Media, media, mediaVariants } from "@prism/db";
import type { MediaProgress } from "@prism/shared";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { blurhashOf, render } from "../photos/process-photo";
import { previewSize, thumbSize } from "../photos/sizes";
import { derivedKey } from "../storage/media-storage";
import { type VideoTools, encodeRendition, extractFrame } from "../videos/encode";
import { type Rendition, planRenditions } from "../videos/ladder";
import {
  HLS_MIME,
  type MasterEntry,
  RENDITION_PLAYLIST,
  buildMasterPlaylist,
  hlsContentType,
  parseMasterPlaylist,
} from "../videos/playlist";
import { type VideoProbe, probeVideo } from "../videos/probe";
import type { MediaJobContext, MediaJobDeps, MediaJobOutcome } from "./process-media";
import { upsertVariants } from "./variants";

type VideoDeps = MediaJobDeps & { video: VideoTools };

/** Share of the progress bar taken by the download, the probe and the poster. */
const PREPARE_PERCENT = 3;
/** At most one progress update per second, besides a new rendition or the first playable one. */
const PROGRESS_EVERY_MS = 1_000;
/** Segments sent to the bucket in parallel. */
const UPLOAD_PARALLELISM = 4;

/** Key of a rendition's file: `{mediaId}/{kind}/{name}`. */
export function renditionKey(mediaId: string, kind: string, name: string): string {
  return `${derivedKey(mediaId, kind)}/${name}`;
}

/** Publishes progress, without flooding Redis. */
function progressReporter(context: MediaJobContext) {
  let last: MediaProgress | null = null;
  let lastAt = 0;
  return async (progress: MediaProgress, force = false) => {
    if (!context.onProgress) return;
    const now = Date.now();
    const changed =
      last?.current !== progress.current ||
      last.playable !== progress.playable ||
      (last.percent !== progress.percent && now - lastAt >= PROGRESS_EVERY_MS);
    if (!force && !changed) return;
    last = progress;
    lastAt = now;
    await context.onProgress(progress);
  };
}

async function uploadFiles(
  deps: VideoDeps,
  mediaId: string,
  kind: string,
  dir: string,
  files: string[],
): Promise<void> {
  // The playlist goes last: once it is there, every segment it lists is too.
  const playlist = files.filter((name) => name === RENDITION_PLAYLIST);
  const others = files.filter((name) => name !== RENDITION_PLAYLIST);
  for (let i = 0; i < others.length; i += UPLOAD_PARALLELISM) {
    await Promise.all(
      others
        .slice(i, i + UPLOAD_PARALLELISM)
        .map((name) =>
          deps.storage.putDerivedFile(
            renditionKey(mediaId, kind, name),
            join(dir, name),
            hlsContentType(name),
          ),
        ),
    );
  }
  for (const name of playlist) {
    await deps.storage.putDerivedFile(
      renditionKey(mediaId, kind, name),
      join(dir, name),
      hlsContentType(name),
    );
  }
}

/**
 * Poster (WebP, 2048 px on the long side), thumbnail and blurhash from one
 * upright frame, then the media row: size, duration, date, place, codecs.
 * Returns false when the media was deleted meanwhile.
 */
async function prepare(
  deps: VideoDeps,
  row: Media,
  dir: string,
  probe: VideoProbe,
  sha256: string,
  signal: AbortSignal | undefined,
): Promise<boolean> {
  const framePath = join(dir, "frame.png");
  await extractFrame(join(dir, "original"), framePath, probe, deps.video, signal);
  const frame = sharp(framePath);
  const { width, height } = await frame.metadata();
  const size = { width, height };
  const [blurhash, poster, thumb] = await Promise.all([
    blurhashOf(frame),
    render(frame, "poster", previewSize(size), (p) => p.webp({ quality: 80 }), "image/webp"),
    render(frame, "thumb", thumbSize(size), (p) => p.webp({ quality: 75 }), "image/webp"),
  ]);
  await Promise.all(
    [poster, thumb].map((image) =>
      deps.storage.putDerived(derivedKey(row.id, image.kind), image.body, image.mime),
    ),
  );

  return deps.db.transaction(async (tx) => {
    const updated = await tx
      .update(media)
      .set({
        width: probe.width,
        height: probe.height,
        durationS: probe.durationS,
        // No recording date: keep the file's modification date (or upload date).
        ...(probe.takenAt ? { takenAt: probe.takenAt } : {}),
        exif: probe.summary,
        lat: probe.lat,
        lng: probe.lng,
        blurhash,
        sha256,
      })
      .where(eq(media.id, row.id))
      .returning({ id: media.id });
    if (updated.length === 0) return false;
    await upsertVariants(
      tx,
      [poster, thumb].map((image) => ({
        mediaId: row.id,
        kind: image.kind,
        s3Key: derivedKey(row.id, image.kind),
        mime: image.mime,
        width: image.width,
        height: image.height,
        sizeBytes: image.body.length,
      })),
    );
    return true;
  });
}

/**
 * Renditions listed by a master playlist left by an earlier attempt, whose
 * variant row is there too: a job that resumes does not encode them again.
 */
async function renditionsAlreadyDone(deps: VideoDeps, mediaId: string): Promise<MasterEntry[]> {
  const rows = await deps.db
    .select({ kind: mediaVariants.kind })
    .from(mediaVariants)
    .where(eq(mediaVariants.mediaId, mediaId));
  const kinds = new Set(rows.map((row) => row.kind));
  if (!kinds.has("hls_master")) return [];
  const master = await deps.storage.getDerived(derivedKey(mediaId, "hls_master"));
  if (!master) return [];
  return parseMasterPlaylist(master.toString("utf8")).filter((entry) => kinds.has(entry.kind));
}

/**
 * Processes a video: probe, poster and thumbnail, then the HLS renditions in
 * the order of `planRenditions`. After each rendition its files are sent, then
 * the master playlist is rewritten with every rendition ready so far: the
 * video plays from the first one on. The media stays `processing` until the
 * last one, then turns `ready`. A run that resumes (retry, restart) skips the
 * renditions already listed.
 */
export async function processVideo(
  deps: VideoDeps,
  row: Media,
  context: MediaJobContext,
): Promise<MediaJobOutcome> {
  const { db, storage, video } = deps;
  const { signal } = context;
  const report = progressReporter(context);
  await db.update(media).set({ status: "processing", error: null }).where(eq(media.id, row.id));

  const dir = await mkdtemp(join(tmpdir(), "prism-video-"));
  try {
    const done = await renditionsAlreadyDone(deps, row.id);
    await report({ percent: 0, current: null, playable: done.length > 0 }, true);

    const originalPath = join(dir, "original");
    const { sha256 } = await storage.downloadOriginal(row.originalKey, originalPath);
    const probe = await probeVideo(video.ffprobe, originalPath);
    if (!(await prepare(deps, row, dir, probe, sha256, signal))) return "missing";

    const plan = planRenditions(probe);
    const entries = new Map<string, MasterEntry>(
      done.filter((entry) => plan.some((r) => r.kind === entry.kind)).map((e) => [e.kind, e]),
    );
    const totalWeight = plan.reduce((sum, rendition) => sum + rendition.weight, 0);
    let doneWeight = plan
      .filter((rendition) => entries.has(rendition.kind))
      .reduce((sum, rendition) => sum + rendition.weight, 0);
    const percentAt = (share: number) =>
      Math.min(
        99,
        Math.floor(PREPARE_PERCENT + ((100 - PREPARE_PERCENT) * share) / Math.max(1, totalWeight)),
      );

    for (const rendition of plan) {
      if (entries.has(rendition.kind)) continue;
      const playable = entries.size > 0;
      await report({ percent: percentAt(doneWeight), current: rendition.kind, playable });
      const encoded = await encodeOne(deps, row.id, dir, rendition, probe, {
        signal,
        onProgress: (share) =>
          void report({
            percent: percentAt(doneWeight + share * rendition.weight),
            current: rendition.kind,
            playable,
          }).catch(() => undefined),
      });
      entries.set(rendition.kind, encoded.entry);
      doneWeight += rendition.weight;

      // Master: the plan's order (720p or the first made, first), ready ones only.
      const master = Buffer.from(
        buildMasterPlaylist(
          plan.flatMap((r) => {
            const entry = entries.get(r.kind);
            return entry ? [entry] : [];
          }),
        ),
      );
      await storage.putDerived(derivedKey(row.id, "hls_master"), master, HLS_MIME);
      const found = await db.select({ id: media.id }).from(media).where(eq(media.id, row.id));
      if (found.length === 0) return "missing";
      await upsertVariants(db, [
        {
          mediaId: row.id,
          kind: rendition.kind,
          s3Key: renditionKey(row.id, rendition.kind, RENDITION_PLAYLIST),
          mime: HLS_MIME,
          width: encoded.entry.width,
          height: encoded.entry.height,
          sizeBytes: encoded.sizeBytes,
        },
        {
          mediaId: row.id,
          kind: "hls_master",
          s3Key: derivedKey(row.id, "hls_master"),
          mime: HLS_MIME,
          width: null,
          height: null,
          sizeBytes: master.length,
        },
      ]);
    }

    const updated = await db
      .update(media)
      .set({ status: "ready", error: null })
      .where(eq(media.id, row.id))
      .returning({ id: media.id });
    if (updated.length === 0) return "missing";
    await report({ percent: 100, current: null, playable: true }, true);
    return "ready";
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function encodeOne(
  deps: VideoDeps,
  mediaId: string,
  dir: string,
  rendition: Rendition,
  probe: VideoProbe,
  options: { signal: AbortSignal | undefined; onProgress: (share: number) => void },
) {
  const out = join(dir, rendition.kind);
  await rm(out, { recursive: true, force: true });
  await mkdir(out);
  const encoded = await encodeRendition(join(dir, "original"), out, rendition, probe, deps.video, {
    signal: options.signal,
    onProgress: options.onProgress,
  });
  await uploadFiles(deps, mediaId, rendition.kind, out, encoded.files);
  // A 4K original weighs gigabytes: free the disk before the next one.
  await rm(out, { recursive: true, force: true });
  return encoded;
}
