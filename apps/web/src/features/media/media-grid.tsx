import type { Media, MediaStatus } from "@prism/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { CircleAlert, Film, Image } from "lucide-react";
import { ErrorState } from "../../components/states/error-state";
import { Button } from "../../components/ui/button";
import { Skeleton } from "../../components/ui/skeleton";
import { cn } from "../../lib/cn";
import { folderMediaQueryOptions } from "./media-api";

const gridClass =
  "grid grid-cols-3 gap-1 sm:grid-cols-4 md:grid-cols-5 md:gap-1.5 lg:grid-cols-6 xl:grid-cols-8";

const badgeBase =
  "inline-flex items-center gap-1.5 rounded-xs px-[7px] py-1 text-[11px] leading-none font-semibold whitespace-nowrap";

/** Verre Badge of each processing status: always a word, never the color alone. */
const statusBadges: Record<MediaStatus, { label: string; className: string }> = {
  pending: {
    label: "En attente",
    className: "bg-warning-soft text-warning shadow-[inset_0_0_0_1px_var(--warning-line)]",
  },
  processing: {
    label: "Traitement",
    className: "bg-accent-soft text-accent-text shadow-[inset_0_0_0_1px_var(--accent-line)]",
  },
  ready: {
    label: "Prêt",
    className: "bg-success-soft text-success shadow-[inset_0_0_0_1px_var(--success-line)]",
  },
  error: {
    label: "Échec",
    className: "bg-danger-soft text-danger shadow-[inset_0_0_0_1px_var(--danger-line)]",
  },
};

function StatusBadge({ media }: { media: Media }) {
  const { label, className } = statusBadges[media.status];
  return (
    <span className={cn(badgeBase, className)} title={media.error ?? undefined}>
      {media.status === "processing" ? (
        <span
          aria-hidden="true"
          className="size-2.5 animate-spin rounded-full border-2 border-current border-r-transparent"
        />
      ) : media.status === "error" ? (
        <CircleAlert aria-hidden="true" className="size-3" />
      ) : (
        <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      )}
      {label}
    </span>
  );
}

/**
 * Verre MediaTile before its thumbnail exists (US-13, US-16): tinted square,
 * photo or video icon, the file name and its processing status.
 */
function MediaTile({ media }: { media: Media }) {
  const Icon = media.type === "video" ? Film : Image;
  return (
    <li className="relative flex aspect-square flex-col items-center justify-center gap-1.5 overflow-hidden rounded-lg bg-tint-2 p-2 text-center">
      <Icon aria-hidden="true" className="size-6 flex-none text-muted" />
      <span className="line-clamp-2 max-w-full text-[11.5px] leading-[14px] font-medium break-all">
        {media.filename}
      </span>
      <StatusBadge media={media} />
    </li>
  );
}

/**
 * The folder's media, newest first, with their status. A plain grid with a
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
