import type { Media, MediaStatus } from "@prism/shared";
import { CircleAlert, Film, Image, Play, RefreshCw } from "lucide-react";
import { type CSSProperties, memo, useEffect, useState } from "react";
import { Link } from "react-router";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import { useRetryMedia } from "../processing/processing-api";
import { useMediaProgress } from "../processing/progress-store";
import { formatPercent } from "../uploads/upload-format";
import { BlurhashFill } from "./blurhash-fill";
import { formatDuration, spokenDuration } from "./media-format";
import type { ViewerLocationState } from "../viewer/viewer-paths";

const badgeBase =
  "inline-flex max-w-full items-center gap-1.5 rounded-xs px-[7px] py-1 text-[11px] leading-none font-semibold whitespace-nowrap";

type PendingStatus = Exclude<MediaStatus, "ready">;

/** Verre Badge of each processing status: always a word, never the color alone. */
const statusBadges: Record<PendingStatus, { label: string; className: string }> = {
  pending: {
    label: "En attente",
    className: "bg-warning-soft text-warning shadow-[inset_0_0_0_1px_var(--warning-line)]",
  },
  processing: {
    label: "Traitement",
    className: "bg-accent-soft text-accent-text shadow-[inset_0_0_0_1px_var(--accent-line)]",
  },
  error: {
    label: "Échec",
    className: "bg-danger-soft text-danger shadow-[inset_0_0_0_1px_var(--danger-line)]",
  },
};

function StatusIcon({ status }: { status: PendingStatus }) {
  if (status === "processing") {
    return (
      <span
        aria-hidden="true"
        className="size-2.5 flex-none animate-spin rounded-full border-2 border-current border-r-transparent"
      />
    );
  }
  if (status === "error") return <CircleAlert aria-hidden="true" className="size-3 flex-none" />;
  return <span aria-hidden="true" className="size-1.5 flex-none rounded-full bg-current" />;
}

function ProgressPercent({ mediaId }: { mediaId: string }) {
  const progress = useMediaProgress(mediaId);
  return progress ? (
    <span className="font-mono tabular-nums">{formatPercent(progress.percent / 100)}</span>
  ) : null;
}

/** Status badge of a tile without a thumbnail, with the progress of a running job. */
function StatusBadge({ media, status }: { media: Media; status: PendingStatus }) {
  const { label, className } = statusBadges[status];
  return (
    <span className={cn(badgeBase, className)} data-testid="media-status">
      <StatusIcon status={status} />
      {label}
      {status === "processing" ? <ProgressPercent mediaId={media.id} /> : null}
    </span>
  );
}

/** Status over a thumbnail (`vr-tile__state`): a dark glass pill on a dimmed image. */
function StatusOverlay({ media, status }: { media: Media; status: PendingStatus }) {
  return (
    <span className="absolute inset-0 z-1 grid place-items-center bg-black/42 text-[11.5px] font-semibold text-white">
      <span
        data-testid="media-status"
        className="inline-flex items-center gap-1.5 rounded-full bg-glass-dark px-2.5 py-1.5 backdrop-blur-sm"
      >
        <StatusIcon status={status} />
        {statusBadges[status].label}
        {status === "processing" ? <ProgressPercent mediaId={media.id} /> : null}
      </span>
    </span>
  );
}

/** Retry button of a failed tile. */
function RetryButton({ media }: { media: Media }) {
  const retry = useRetryMedia();
  return (
    <Button
      size="sm"
      className="h-7 px-2 text-[11.5px]"
      loading={retry.isPending}
      aria-label={`Relancer ${media.filename}`}
      onClick={() => {
        retry.mutate({
          id: media.id,
          folderId: media.folderId,
          error: media.error,
          filename: media.filename,
        });
      }}
    >
      <RefreshCw aria-hidden="true" className="size-3" />
      Relancer
    </Button>
  );
}

/** Opened from the grid: closing the viewer goes back in the history. */
const viewerState: ViewerLocationState = { fromGrid: true };

/** Thumbnails already shown once: scrolled back into view, they appear at once. */
const shownThumbs = new Set<string>();

/** Length of the thumbnail's fade over the blurhash. */
const FADE_MS = 300;

/**
 * The blurhash, then the thumbnail faded in over it once loaded (300 ms);
 * the blurhash goes once covered, so a screen of tiles is one image each.
 */
function Picture({
  blurhash,
  url,
  onError,
}: {
  blurhash: string | null;
  url: string | null;
  onError: () => void;
}) {
  const known = url !== null && shownThumbs.has(url);
  const [state, setState] = useState<"loading" | "fading" | "shown" | "failed">(
    known ? "shown" : "loading",
  );
  useEffect(() => {
    if (state !== "fading") return;
    const timer = setTimeout(() => {
      setState("shown");
    }, FADE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [state]);
  return (
    <>
      {blurhash && state !== "shown" ? <BlurhashFill hash={blurhash} /> : null}
      {url && state !== "failed" ? (
        <img
          src={url}
          alt=""
          decoding="async"
          draggable={false}
          onLoad={() => {
            if (state !== "loading") return;
            shownThumbs.add(url);
            setState("fading");
          }}
          onError={() => {
            setState("failed");
            onError();
          }}
          className={cn(
            "absolute inset-0 size-full object-cover",
            state === "loading" && "opacity-0",
            state === "fading" && "transition-opacity duration-300 ease-verre",
          )}
        />
      ) : null}
    </>
  );
}

/** What a screen reader says of a tile: name, video length, status. */
function tileLabel(media: Media): string {
  const parts = [media.filename];
  if (media.type === "video") {
    parts.push(media.durationS === null ? "vidéo" : `vidéo de ${spokenDuration(media.durationS)}`);
  }
  if (media.status !== "ready") parts.push(statusBadges[media.status].label);
  if (media.status === "error" && media.error) parts.push(media.error);
  return parts.join(", ");
}

export interface MediaTileProps {
  media: Media;
  /** Address of the media in the viewer. */
  href: string;
  /** Position in the folder (0-based), and the folder's number of media. */
  index: number;
  setSize: number;
  tabIndex: number;
  onFocusIndex: (index: number) => void;
  /** A thumbnail did not load: its signed URL may have expired. */
  onThumbError: () => void;
  style?: CSSProperties;
}

/**
 * Verre MediaTile: a square link that opens the media in the viewer
 * (US-17), which grows out of it. Its thumbnail fades in over the blurhash; a video shows
 * its duration. Until processed: tinted square, photo or video icon, file
 * name and a status badge kept live (US-15), with the progress of a running
 * job and « Relancer » after a failure; over a thumbnail already made (a
 * video being transcoded), the status sits on the dimmed image.
 */
export const MediaTile = memo(function MediaTile({
  media,
  href,
  index,
  setSize,
  tabIndex,
  onFocusIndex,
  onThumbError,
  style,
}: MediaTileProps) {
  const { status, thumbUrl, blurhash } = media;
  const Icon = media.type === "video" ? Film : Image;
  const hasPicture = thumbUrl !== null && status !== "error";
  const isBare = !hasPicture && status !== "ready";
  // Ready now, not when the tile appeared: the change is shown.
  const [mountedStatus] = useState(status);
  const becameReady = status === "ready" && mountedStatus !== "ready";

  return (
    <div
      role="listitem"
      aria-posinset={index + 1}
      aria-setsize={setSize}
      data-index={index}
      data-media-id={media.id}
      data-status={status}
      title={status === "error" ? (media.error ?? undefined) : undefined}
      className="group relative isolate"
      style={style}
    >
      <div
        aria-hidden="true"
        className={cn(
          "absolute inset-0 overflow-hidden rounded-lg bg-tint-2 max-sm:rounded-md",
          // Hover and focus: the top darkens a little (Verre .vr-tile::after).
          "after:pointer-events-none after:absolute after:inset-0 after:z-1 after:bg-linear-to-b after:from-black/35 after:to-40% after:opacity-0 after:transition-opacity after:duration-200 group-hover:after:opacity-100 group-focus-within:after:opacity-100",
        )}
      >
        {isBare ? (
          <div
            className={cn(
              "flex size-full flex-col items-center justify-center gap-1.5 p-2 text-center",
              // Room for « Relancer », drawn over the link at the bottom.
              status === "error" && "pb-10",
            )}
          >
            {status === "error" ? null : (
              <Icon aria-hidden="true" className="size-6 flex-none text-muted" />
            )}
            <span className="line-clamp-2 max-w-full text-[11.5px] leading-[14px] font-medium break-all">
              {media.filename}
            </span>
            <StatusBadge media={media} status={status} />
          </div>
        ) : (
          <div
            className={cn(
              "absolute inset-0",
              // Became ready on screen (US-15): revealed in a fade, not on every scroll.
              becameReady && "animate-[fade-in_300ms_var(--ease-verre)]",
            )}
          >
            <Picture
              key={thumbUrl ?? blurhash ?? "none"}
              blurhash={blurhash}
              url={thumbUrl}
              onError={onThumbError}
            />
            {/* Ready but no thumbnail yet: its name, over the blurhash. */}
            {thumbUrl === null ? (
              <span className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-linear-to-t from-glass-dark to-transparent px-2 pt-5 pb-1.5 text-[11px] leading-[14px] font-medium text-on-glass-dark">
                <Icon aria-hidden="true" className="size-3 flex-none" />
                <span className="truncate">{media.filename}</span>
              </span>
            ) : media.type === "video" ? (
              <span className="absolute right-[7px] bottom-[7px] z-2 inline-flex items-center gap-1 rounded-full bg-white/22 px-[7px] py-1 font-mono text-[10.5px] leading-none font-semibold text-white tabular-nums backdrop-blur-sm">
                <Play aria-hidden="true" className="size-[9px] fill-current" />
                {media.durationS === null ? null : formatDuration(media.durationS)}
              </span>
            ) : null}
            {status === "ready" ? null : <StatusOverlay media={media} status={status} />}
          </div>
        )}
      </div>
      <Link
        to={href}
        state={viewerState}
        data-grid-item=""
        tabIndex={tabIndex}
        draggable={false}
        onFocus={() => {
          onFocusIndex(index);
        }}
        className="absolute inset-0 rounded-lg max-sm:rounded-md"
      >
        <span className="sr-only">{tileLabel(media)}</span>
      </Link>
      {status === "error" ? (
        <div className="absolute bottom-2 left-1/2 z-2 -translate-x-1/2">
          <RetryButton media={media} />
        </div>
      ) : null}
    </div>
  );
});
