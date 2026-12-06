import type { BreadcrumbItem, FolderDetail, FolderSummary } from "@prism/shared";
import type { Crumb, PageMeta } from "../../shell/page-meta";

/** How the interface names the root folder, whatever its stored name. */
export const ROOT_LABEL = "Mes photos";

/** Address of a folder: `/` for the root, `/f/:id` for the others. */
export function folderUrl(id: string, isRoot = false): string {
  return isRoot ? "/" : `/f/${id}`;
}

/** Breadcrumb of the shell, from the API's breadcrumb (root first). */
export function folderCrumbs(breadcrumb: readonly BreadcrumbItem[]): Crumb[] {
  return breadcrumb.map((item, index) =>
    index === 0
      ? { label: ROOT_LABEL, to: folderUrl(item.id, true) }
      : { label: item.name, to: folderUrl(item.id) },
  );
}

const numberFormat = new Intl.NumberFormat("fr-FR");

/** A count as the page writes it: « 10 000 ». */
export function formatCount(count: number): string {
  return numberFormat.format(count);
}

function plural(count: number, one: string, many: string): string {
  return `${numberFormat.format(count)} ${count > 1 ? many : one}`;
}

type Counts = Pick<FolderSummary, "childCount" | "mediaCount">;

/** "3 dossiers · 248 éléments", or "Vide". */
export function contentsLabel({ childCount, mediaCount }: Counts): string {
  const parts = [];
  if (childCount > 0) parts.push(plural(childCount, "dossier", "dossiers"));
  if (mediaCount > 0) parts.push(plural(mediaCount, "élément", "éléments"));
  return parts.length > 0 ? parts.join(" · ") : "Vide";
}

/** Short count of a folder card: its media, else its sub-folders, else "Vide". */
export function cardCountLabel({ childCount, mediaCount }: Counts): string {
  if (mediaCount > 0) return plural(mediaCount, "élément", "éléments");
  if (childCount > 0) return plural(childCount, "dossier", "dossiers");
  return "Vide";
}

/** What a folder page tells the shell: title, breadcrumb and mobile subtitle. */
export function folderPageMeta(detail: FolderDetail): PageMeta {
  const crumbs = folderCrumbs(detail.breadcrumb);
  return {
    title: crumbs.at(-1)?.label ?? ROOT_LABEL,
    crumbs,
    subtitle: contentsLabel(detail.folder),
  };
}

/**
 * Title and breadcrumb of a folder still loading, from folders already in the
 * cache (its parent's children or a descendant's breadcrumb), so the top bar
 * does not blink while the folder loads.
 */
export function provisionalPageMeta(
  id: string,
  cached: readonly (FolderDetail | undefined)[],
): PageMeta {
  for (const detail of cached) {
    if (!detail) continue;
    const index = detail.breadcrumb.findIndex((item) => item.id === id);
    if (index >= 0) return metaOf(detail.breadcrumb.slice(0, index + 1));
    const child = detail.children.find((item) => item.id === id);
    if (child) return metaOf([...detail.breadcrumb, { id: child.id, name: child.name }]);
  }
  return {
    title: "Dossier",
    crumbs: [
      { label: ROOT_LABEL, to: "/" },
      { label: "Dossier", to: folderUrl(id) },
    ],
  };
}

function metaOf(breadcrumb: readonly BreadcrumbItem[]): PageMeta {
  const crumbs = folderCrumbs(breadcrumb);
  return { title: crumbs.at(-1)?.label ?? ROOT_LABEL, crumbs };
}
