import { type FolderDetail, type FolderSummary, ROOT_FOLDER_ALIAS } from "@prism/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, ArrowDownAZ, FolderPlus, FolderX } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { Suspense, lazy, useEffect, useId, useRef, useState } from "react";
import { Link, Navigate, useParams } from "react-router";
import { EmptyState } from "../../components/states/empty-state";
import { LoadingState } from "../../components/states/loading-state";
import { QueryView } from "../../components/states/query-view";
import { Button } from "../../components/ui/button";
import { Kbd } from "../../components/ui/kbd";
import { ApiRequestError } from "../../lib/api-client";
import { useHotkey } from "../../lib/use-hotkey";
import { DESKTOP_QUERY, useMediaQuery } from "../../lib/use-media-query";
import { SegmentedControl } from "../../components/ui/segmented-control";
import { MediaGrid, type MediaGridHandle } from "../media/media-grid";
import { useMediaSort } from "../media/media-sort";
import { useUpload, useUploadTarget } from "../uploads/upload-context";
import { usePageMeta } from "../../shell/page-meta";
import { TopBarActions } from "../../shell/top-bar-slot";
import { useCreateFolder } from "./create-folder";
import { folderKeys, folderQueryOptions } from "./folder-api";
import { FolderActionsSheet } from "./folder-actions-sheet";
import { findFolderCard } from "./folder-card";
import { FolderEmptyState } from "./folder-empty-state";
import {
  ROOT_LABEL,
  contentsLabel,
  formatCount,
  folderPageMeta,
  provisionalPageMeta,
} from "./folder-format";
import { FolderGrid } from "./folder-grid";
import { NewFolderDialog } from "./new-folder-dialog";
import { useRenameFolder } from "./rename-folder";
import {
  RenameFolderDialog,
  type RenameTarget,
  renameTargetOfChild,
  renameTargetOfPage,
} from "./rename-folder-dialog";

/** The viewer (US-17), loaded apart from the first page: asked for once a folder shows media. */
const loadViewer = () => import("../viewer/media-viewer");
const MediaViewer = lazy(() => loadViewer().then((module) => ({ default: module.MediaViewer })));

/** Shortcut of Nouveau dossier (maquette Main: `N`). */
const NEW_FOLDER_KEY = "n";

const sectionLabel =
  "flex items-baseline justify-between gap-3 text-[11px] leading-[14px] font-semibold tracking-[.08em] text-muted uppercase";

const SORT_OPTIONS = [
  { value: "date", label: "Date", icon: CalendarDays },
  { value: "name", label: "Nom", icon: ArrowDownAZ },
] as const;

function SectionTitle({ id, label, count }: { id: string; label: string; count: string }) {
  return (
    <h2 id={id} className={sectionLabel}>
      {label}
      <span className="font-mono text-xs font-medium tracking-normal normal-case tabular-nums">
        {count}
      </span>
    </h2>
  );
}

/**
 * Rename from a card (menu, F2) or, on mobile, of the page's folder (actions
 * Sheet). The target stays set while the dialog closes; the focus goes back
 * to the renamed card, wherever the new name sorted it.
 */
function useRenameDialog(detail: FolderDetail) {
  const queryClient = useQueryClient();
  const renameFolder = useRenameFolder();
  const [target, setTarget] = useState<RenameTarget | null>(null);
  const [open, setOpen] = useState(false);

  function start(next: RenameTarget | null) {
    if (!next) return;
    setTarget(next);
    setOpen(true);
  }

  const parentId = detail.folder.parentId;
  const pageTarget =
    parentId === null
      ? undefined
      : () => {
          // The parent's page, if visited, tells the sibling names (any cache key).
          const parent = queryClient
            .getQueriesData<FolderDetail>({ queryKey: folderKeys.all })
            .map(([, data]) => data)
            .find((data) => data?.folder.id === parentId);
          start(renameTargetOfPage(detail, parent));
        };

  return {
    renameChild: (child: FolderSummary) => {
      start(renameTargetOfChild(detail, child));
    },
    renamePage: pageTarget,
    dialog: (
      <RenameFolderDialog
        open={open}
        onOpenChange={setOpen}
        target={target}
        onRename={(renamed, name) => {
          renameFolder.mutate({ id: renamed.folder.id, name, previousName: renamed.folder.name });
        }}
        onCloseAutoFocus={(event) => {
          const card = target ? findFolderCard(target.folder.id) : null;
          if (card) {
            event.preventDefault();
            card.focus();
          }
        }}
      />
    ),
  };
}

/**
 * The folder: title, counts and Nouveau dossier (button, `N`, mobile actions),
 * sub-folders first (rename from their menu or F2), then its media with their
 * status (thumbnails in US-16). It is the target of imports while on screen.
 * `queryId` is the key of this detail in the cache (`root` or the id).
 */
function FolderView({
  detail,
  queryId,
  viewing,
}: {
  detail: FolderDetail;
  queryId: string;
  /** The media open in the viewer (`/f/:folderId/m/:mediaId`). */
  viewing: string | undefined;
}) {
  const { folder, children } = detail;
  const isRoot = folder.parentId === null;
  const title = isRoot ? ROOT_LABEL : folder.name;
  const isEmpty = children.length === 0 && folder.mediaCount === 0;
  const foldersId = useId();
  const mediaId = useId();
  const [creating, setCreating] = useState(false);
  const createFolder = useCreateFolder();
  const openNewFolder = () => {
    setCreating(true);
  };
  useHotkey(NEW_FOLDER_KEY, openNewFolder);
  const rename = useRenameDialog(detail);
  const [sort, setSort] = useMediaSort(folder.id);
  const gridRef = useRef<MediaGridHandle>(null);
  const hasMediaToOpen = folder.mediaCount > 0;
  useEffect(() => {
    if (hasMediaToOpen) void loadViewer();
  }, [hasMediaToOpen]);
  const hasMedia = folder.mediaCount > 0;
  const sortControl = (className: string) => (
    <SegmentedControl
      label="Trier les photos et vidéos"
      value={sort}
      onValueChange={setSort}
      options={SORT_OPTIONS}
      className={className}
    />
  );
  // Importer, the drop zone and the mobile sheet send files to this folder.
  useUploadTarget({ id: folder.id, name: title });
  const upload = useUpload();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const openImport = () => {
    if (isDesktop) upload.pick("files");
    else upload.setSheetOpen(true);
  };

  return (
    <div className="flex flex-1 flex-col gap-6 md:gap-7">
      <div className="flex items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1 max-md:sr-only">
          <h1 className="truncate text-[32px] leading-[38px] font-bold tracking-[-0.02em]">
            {title}
          </h1>
          <p className="font-mono text-xs leading-4 font-medium text-muted tabular-nums">
            {contentsLabel(folder)}
          </p>
        </div>
        <div className="flex flex-none items-center gap-2.5 max-md:hidden">
          {hasMedia ? sortControl("") : null}
          <Button onClick={openNewFolder} aria-keyshortcuts="N">
            <FolderPlus aria-hidden="true" className="size-4" />
            Nouveau dossier
            <Kbd>N</Kbd>
          </Button>
        </div>
      </div>

      <TopBarActions>
        <FolderActionsSheet
          detail={detail}
          onNewFolder={openNewFolder}
          onRename={rename.renamePage}
        />
      </TopBarActions>
      <NewFolderDialog
        open={creating}
        onOpenChange={setCreating}
        detail={detail}
        onCreate={(name) => {
          createFolder.mutate({ parentId: folder.id, queryId, name });
        }}
      />
      {rename.dialog}

      {isEmpty ? (
        <div className="grid flex-1 place-items-center">
          <FolderEmptyState isRoot={isRoot} onImport={openImport} onNewFolder={openNewFolder} />
        </div>
      ) : null}

      {children.length > 0 ? (
        <section aria-labelledby={foldersId} className="flex flex-col gap-2.5 md:gap-3">
          <SectionTitle id={foldersId} label="Dossiers" count={formatCount(children.length)} />
          <FolderGrid
            folders={children}
            label={`Sous-dossiers de ${title}`}
            onRename={rename.renameChild}
          />
        </section>
      ) : null}

      {hasMedia ? (
        <section aria-labelledby={mediaId} className="flex flex-col gap-2.5 md:gap-3">
          <div className="flex items-center gap-3 [&>h2]:flex-1">
            <SectionTitle
              id={mediaId}
              label="Photos et vidéos"
              count={formatCount(folder.mediaCount)}
            />
            {/* Mobile: the order sits by the section, the page has no header row. */}
            {sortControl("md:hidden")}
          </div>
          <MediaGrid
            // A new order starts a new grid: at the top, focus on its first tile.
            key={sort}
            folder={folder}
            sort={sort}
            count={folder.mediaCount}
            label={`Photos et vidéos de ${title}`}
            handleRef={gridRef}
          />
        </section>
      ) : null}

      <AnimatePresence>
        {viewing ? (
          <Suspense key="viewer" fallback={null}>
            <MediaViewer folder={folder} mediaId={viewing} sort={sort} gridRef={gridRef} />
          </Suspense>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function FolderNotFound() {
  return (
    <div className="grid flex-1 place-items-center">
      <EmptyState
        icon={FolderX}
        title="Ce dossier est introuvable"
        text="Il a peut-être été supprimé, ou le lien est incomplet."
        actions={
          <Link
            to="/"
            className="inline-flex h-[38px] items-center rounded-md bg-tint-1 px-3.5 text-[13px] font-semibold text-fg shadow-[inset_0_0_0_1px_var(--glass-line)] hover:bg-tint-2"
          >
            Retour à mes photos
          </Link>
        }
      />
    </div>
  );
}

function isNotFound(error: unknown): boolean {
  return error instanceof ApiRequestError && error.status === 404;
}

/**
 * A folder page: `/` is the root, `/f/:folderId` any other folder, so the
 * address can be shared, reloaded and walked with the browser's history.
 * `/f/:folderId/m/:mediaId` opens a media of it in the viewer, over the page.
 */
export function FolderPage() {
  const { folderId, mediaId } = useParams();
  const id = folderId ?? ROOT_FOLDER_ALIAS;
  const query = useQuery(folderQueryOptions(id));
  const queryClient = useQueryClient();
  const detail = query.data;
  const notFound = detail === undefined && isNotFound(query.error);

  usePageMeta(
    detail
      ? folderPageMeta(detail)
      : notFound
        ? {
            title: "Dossier introuvable",
            crumbs: [
              { label: ROOT_LABEL, to: "/" },
              { label: "Dossier introuvable", to: `/f/${id}` },
            ],
          }
        : id === ROOT_FOLDER_ALIAS
          ? { title: ROOT_LABEL, crumbs: [{ label: ROOT_LABEL, to: "/" }] }
          : provisionalPageMeta(
              id,
              queryClient
                .getQueriesData<FolderDetail>({ queryKey: folderKeys.all })
                .map(([, data]) => data),
            ),
  );

  // The root has one address: /f/<rootId> and /f/root lead to / (its media keep theirs).
  if (folderId !== undefined && detail?.folder.parentId === null && mediaId === undefined) {
    return <Navigate to="/" replace />;
  }
  if (notFound) return <FolderNotFound />;

  return (
    <QueryView
      query={query}
      loading={<LoadingState label="Chargement du dossier" />}
      errorTitle="Impossible de charger ce dossier"
    >
      {(data) => <FolderView detail={data} queryId={id} viewing={mediaId} />}
    </QueryView>
  );
}
