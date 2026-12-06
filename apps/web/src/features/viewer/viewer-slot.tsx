import type { Media, MediaSort } from "@prism/shared";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert, Film, Image, Play } from "lucide-react";
import { type Ref, useState } from "react";
import { cn } from "../../lib/cn";
import { BlurhashFill } from "../media/blurhash-fill";
import { mediaDetailQueryOptions } from "../media/media-api";
import { formatDuration } from "../media/media-format";
import { type Box, fitBox } from "./viewer-geometry";
import { pictureSize, previewOf } from "./viewer-images";

/** What a media not processed yet shows instead of its picture. */
const pendingTexts = {
  pending: "En attente de traitement",
  processing: "Traitement en cours",
  error: "Le traitement a échoué",
} as const;

/** A media that has no picture yet: its kind, name and status, centered. */
function PendingMedia({ media }: { media: Media }) {
  const Icon = media.status === "error" ? CircleAlert : media.type === "video" ? Film : Image;
  const status = media.status === "ready" ? null : media.status;
  return (
    <div className="absolute inset-0 grid place-items-center p-6">
      <div className="flex max-w-[320px] flex-col items-center gap-2 text-center text-on-glass-dark">
        <Icon
          aria-hidden="true"
          className={cn("size-9", status === "error" ? "text-danger-on-dark" : "text-white/60")}
        />
        <p className="text-[15px] font-semibold break-all">{media.filename}</p>
        {status ? (
          <p className="text-[13px] text-white/70">
            {status === "error" && media.error ? media.error : pendingTexts[status]}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export interface ViewerSlotProps {
  media: Media;
  sort: MediaSort;
  /** -1, 0 or 1: before, on or after the screen, in the sliding track. */
  offset: -1 | 0 | 1;
  /** Where pictures lay out on the screen, and the distance between two slots. */
  area: Box;
  pitch: number;
  /** Whether the browser reads AVIF; null while unknown (thumbnail only). */
  readsAvif: boolean | null;
  /** The frame of the picture on screen, for the shared transition. */
  frameRef?: Ref<HTMLDivElement>;
}

/**
 * One media in the viewer's track: its picture fitted to the screen, the
 * blurhash and the thumbnail first (already in the browser's cache from the
 * grid), the 2048 px preview faded in over them once loaded. The media on
 * each side sit one screen away, ready for a swipe.
 */
export function ViewerSlot({
  media,
  sort,
  offset,
  area,
  pitch,
  readsAvif,
  frameRef,
}: ViewerSlotProps) {
  const { data: detail } = useQuery(mediaDetailQueryOptions(media.id, sort));
  const shown = detail ?? media;
  const [avifFailed, setAvifFailed] = useState(false);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const preview = detail && readsAvif !== null ? previewOf(detail, readsAvif && !avifFailed) : null;
  const size = pictureSize(shown, detail);
  const box = size ? fitBox(size.width, size.height, area) : null;
  const thumbUrl = shown.thumbUrl;
  const hidden = offset !== 0;

  if (!box || (shown.status === "error" && !thumbUrl)) {
    return (
      <div
        aria-hidden={hidden || undefined}
        className="absolute inset-0"
        style={{ transform: `translateX(${offset * pitch}px)` }}
      >
        <PendingMedia media={shown} />
      </div>
    );
  }

  const previewShown = preview !== null && loadedUrl === preview.url;
  return (
    <div
      ref={frameRef}
      aria-hidden={hidden || undefined}
      data-viewer-frame={offset === 0 ? "" : undefined}
      className="absolute overflow-hidden bg-white/4 shadow-[0_30px_80px_rgba(0,0,0,.5)]"
      style={{
        left: box.left + offset * pitch,
        top: box.top,
        width: box.width,
        height: box.height,
      }}
    >
      {shown.blurhash && !previewShown ? <BlurhashFill hash={shown.blurhash} /> : null}
      {thumbUrl && !previewShown ? (
        <img
          src={thumbUrl}
          alt=""
          draggable={false}
          className="absolute inset-0 size-full object-cover"
        />
      ) : null}
      {preview ? (
        <img
          key={preview.url}
          src={preview.url}
          alt={offset === 0 ? shown.filename : ""}
          draggable={false}
          data-preview={preview.kind}
          onLoad={() => {
            setLoadedUrl(preview.url);
          }}
          onError={() => {
            if (preview.kind === "preview_avif") setAvifFailed(true);
          }}
          className={cn(
            "absolute inset-0 size-full object-cover transition-opacity duration-150 ease-verre",
            !previewShown && "opacity-0",
          )}
        />
      ) : null}
      {shown.type === "video" ? (
        // Playing comes with the video player (US-19): the poster for now.
        <span className="absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-glass-dark px-2.5 py-1.5 font-mono text-[11.5px] leading-none font-medium text-on-glass-dark tabular-nums backdrop-blur-md">
          <Play aria-hidden="true" className="size-3 fill-current" />
          Vidéo
          {shown.durationS === null ? null : ` · ${formatDuration(shown.durationS)}`}
        </span>
      ) : null}
    </div>
  );
}
