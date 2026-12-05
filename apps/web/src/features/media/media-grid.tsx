import type { Media, MediaStatus } from "@prism/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { decode, isBlurhashValid } from "blurhash";
import { CircleAlert, Film, Image, RefreshCw } from "lucide-react";
import { useEffect, useRef } from "react";
import { ErrorState } from "../../components/states/error-state";
import { Button } from "../../components/ui/button";
import { Skeleton } from "../../components/ui/skeleton";
import { cn } from "../../lib/cn";
import { useRetryMedia } from "../processing/processing-api";
import { useMediaProgress } from "../processing/progress-store";
import { formatPercent } from "../uploads/upload-format";
import { folderMediaQueryOptions } from "./media-api";

const gridClass =
  "grid grid-cols-3 gap-1 sm:grid-cols-4 md:grid-cols-5 md:gap-1.5 lg:grid-cols-6 xl:grid-cols-8";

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

function StatusBadge({ media, status }: { media: Media; status: PendingStatus }) {
  const progress = useMediaProgress(media.id);
  const { label, className } = statusBadges[status];
  return (
    <span className={cn(badgeBase, className)} data-testid="media-status">
      {status === "processing" ? (
        <span
          aria-hidden="true"
          className="size-2.5 flex-none animate-spin rounded-full border-2 border-current border-r-transparent"
        />
      ) : status === "error" ? (
        <CircleAlert aria-hidden="true" className="size-3 flex-none" />
      ) : (
        <span aria-hidden="true" className="size-1.5 flex-none rounded-full bg-current" />
      )}
      {label}
      {status === "processing" && progress ? (
        <span className="font-mono tabular-nums">{formatPercent(progress.percent / 100)}</span>
      ) : null}
    </span>
  );
}

/** The blurhash of a ready media, drawn small and stretched (until thumbnails, US-16). */
function BlurhashFill({ hash, className }: { hash: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || !isBlurhashValid(hash).result) return;
    const pixels = decode(hash, BLURHASH_SIZE, BLURHASH_SIZE);
    const image = context.createImageData(BLURHASH_SIZE, BLURHASH_SIZE);
    image.data.set(pixels);
    context.putImageData(image, 0, 0);
  }, [hash]);
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      width={BLURHASH_SIZE}
      height={BLURHASH_SIZE}
      className={cn("absolute inset-0 size-full", className)}
    />
  );
}

const BLURHASH_SIZE = 32;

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

/**
 * Verre MediaTile until the thumbnails (US-16). Not ready: tinted square,
 * photo or video icon, file name and a status badge updated live (US-15),
 * with the progress of a running job and « Relancer » after a failure.
 * Ready: the media's blurhash, revealed in a fade.
 */
function MediaTile({ media }: { media: Media }) {
  const Icon = media.type === "video" ? Film : Image;
  const { status } = media;
  return (
    <li
      data-status={status}
      title={status === "error" ? (media.error ?? undefined) : undefined}
      className="relative isolate aspect-square overflow-hidden rounded-lg bg-tint-2"
    >
      {status === "ready" ? (
        <div className="absolute inset-0 animate-[fade-in_300ms_var(--ease-verre)]">
          {media.blurhash ? <BlurhashFill key={media.blurhash} hash={media.blurhash} /> : null}
          <span className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-linear-to-t from-glass-dark to-transparent px-2 pt-5 pb-1.5 text-[11px] leading-[14px] font-medium text-on-glass-dark">
            <Icon aria-hidden="true" className="size-3 flex-none" />
            <span className="truncate">{media.filename}</span>
          </span>
          <span className="sr-only">Prêt</span>
        </div>
      ) : (
        <div className="flex size-full flex-col items-center justify-center gap-1.5 p-2 text-center">
          {status === "error" ? null : (
            <Icon aria-hidden="true" className="size-6 flex-none text-muted" />
          )}
          <span className="line-clamp-2 max-w-full text-[11.5px] leading-[14px] font-medium break-all">
            {media.filename}
          </span>
          <StatusBadge media={media} status={status} />
          {status === "error" ? (
            <>
              <span className="sr-only">{media.error}</span>
              <RetryButton media={media} />
            </>
          ) : null}
        </div>
      )}
    </li>
  );
}

/**
 * The folder's media, newest first, with their status, kept live by the
 * server events (US-15). A plain grid with a
 * "Afficher plus" button until the virtualized grid of thumbnails (US-16).
 */
export function MediaGrid({
  folderId,
  count,
  label,
}: {
  folderId: string;
  /** Number of media announced by the folder, for the placeholders. */
  count: number;
  label: string;
}) {
  const query = useInfiniteQuery(folderMediaQueryOptions(folderId));

  if (query.isPending) {
    return (
      <ul aria-label={label} aria-busy="true" className={gridClass}>
        {Array.from({ length: Math.min(Math.max(count, 1), 16) }, (_, i) => (
          <li key={i}>
            <Skeleton className="aspect-square rounded-lg" />
          </li>
        ))}
      </ul>
    );
  }
  if (query.isError) {
    return (
      <ErrorState
        title="Impossible d'afficher les photos"
        error={query.error}
        retrying={query.isRefetching}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const items = query.data.pages.flatMap((page) => page.items);
  return (
    <div className="flex flex-col items-center gap-4">
      <ul aria-label={label} className={cn(gridClass, "w-full")}>
        {items.map((media) => (
          <MediaTile key={media.id} media={media} />
        ))}
      </ul>
      {query.hasNextPage ? (
        <Button
          loading={query.isFetchingNextPage}
          loadingLabel="Chargement…"
          onClick={() => void query.fetchNextPage()}
        >
          Afficher plus
        </Button>
      ) : null}
    </div>
  );
}
