import { type FolderDetail, ROOT_FOLDER_ALIAS } from "@prism/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderX } from "lucide-react";
import { useId } from "react";
import { Link, Navigate, useParams } from "react-router";
import { EmptyState } from "../../components/states/empty-state";
import { LoadingState } from "../../components/states/loading-state";
import { QueryView } from "../../components/states/query-view";
import { ApiRequestError } from "../../lib/api-client";
import { usePageMeta } from "../../shell/page-meta";
import { folderKeys, folderQueryOptions } from "./folder-api";
import { FolderEmptyState } from "./folder-empty-state";
import { ROOT_LABEL, contentsLabel, folderPageMeta, provisionalPageMeta } from "./folder-format";
import { FolderGrid } from "./folder-grid";

const sectionLabel =
  "flex items-baseline justify-between gap-3 text-[11px] leading-[14px] font-semibold tracking-[.08em] text-muted uppercase";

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

/** The folder: title and counts, sub-folders first, then its media (grid in US-16). */
function FolderView({ detail }: { detail: FolderDetail }) {
  const { folder, children } = detail;
  const isRoot = folder.parentId === null;
  const title = isRoot ? ROOT_LABEL : folder.name;
  const isEmpty = children.length === 0 && folder.mediaCount === 0;
  const foldersId = useId();
  const mediaId = useId();

  return (
    <div className="flex flex-1 flex-col gap-6 md:gap-7">
      <div className="flex min-w-0 flex-col gap-1 max-md:sr-only">
        <h1 className="truncate text-[32px] leading-[38px] font-bold tracking-[-0.02em]">
          {title}
        </h1>
        <p className="font-mono text-xs leading-4 font-medium text-muted tabular-nums">
          {contentsLabel(folder)}
        </p>
      </div>

      {isEmpty ? (
        <div className="grid flex-1 place-items-center">
          <FolderEmptyState isRoot={isRoot} />
        </div>
      ) : null}

      {children.length > 0 ? (
        <section aria-labelledby={foldersId} className="flex flex-col gap-2.5 md:gap-3">
          <SectionTitle id={foldersId} label="Dossiers" count={String(children.length)} />
          <FolderGrid folders={children} label={`Sous-dossiers de ${title}`} />
        </section>
      ) : null}

      {folder.mediaCount > 0 ? (
        <section aria-labelledby={mediaId} className="flex flex-col gap-2.5 md:gap-3">
          <SectionTitle id={mediaId} label="Photos et vidéos" count={String(folder.mediaCount)} />
          <p className="text-sm text-muted">La grille des photos arrive bientôt.</p>
        </section>
      ) : null}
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
 */
export function FolderPage() {
  const { folderId } = useParams();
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

  // The root has one address: /f/<rootId> and /f/root lead to /.
  if (folderId !== undefined && detail?.folder.parentId === null) {
    return <Navigate to="/" replace />;
  }
  if (notFound) return <FolderNotFound />;

  return (
    <QueryView
      query={query}
      loading={<LoadingState label="Chargement du dossier" />}
      errorTitle="Impossible de charger ce dossier"
    >
      {(data) => <FolderView detail={data} />}
    </QueryView>
  );
}
