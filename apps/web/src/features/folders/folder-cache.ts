import { type FolderDetail, type FolderSummary, compareFolderNames } from "@prism/shared";

/** Prefix of the id of a folder shown before the API confirms it. */
const PENDING_PREFIX = "pending-";

/** Id of a folder being created, unique on this page. */
export function pendingFolderId(): string {
  return `${PENDING_PREFIX}${crypto.randomUUID()}`;
}

/** True for a folder shown optimistically, which has no page yet. */
export function isPendingFolderId(id: string): boolean {
  return id.startsWith(PENDING_PREFIX);
}

/** The card shown while `POST /folders` runs: empty, named as typed. */
export function pendingFolder(
  id: string,
  parentId: string,
  name: string,
  now = new Date(),
): FolderSummary {
  const at = now.toISOString();
  return { id, parentId, name, createdAt: at, updatedAt: at, childCount: 0, mediaCount: 0 };
}

function sortByName(children: FolderSummary[]): FolderSummary[] {
  return children.sort((a, b) => compareFolderNames(a.name, b.name));
}

/** The detail with one more sub-folder, at its place in natural name order. */
export function withChild(detail: FolderDetail, child: FolderSummary): FolderDetail {
  return {
    ...detail,
    folder: { ...detail.folder, childCount: detail.folder.childCount + 1 },
    children: sortByName([...detail.children, child]),
  };
}

/** The detail without the sub-folder `id` (creation refused): back as before. */
export function withoutChild(detail: FolderDetail, id: string): FolderDetail {
  if (!detail.children.some((child) => child.id === id)) return detail;
  return {
    ...detail,
    folder: { ...detail.folder, childCount: Math.max(0, detail.folder.childCount - 1) },
    children: detail.children.filter((child) => child.id !== id),
  };
}

/** The detail with the pending sub-folder `id` replaced by the one the API created. */
export function withConfirmedChild(
  detail: FolderDetail,
  id: string,
  created: FolderSummary,
): FolderDetail {
  if (!detail.children.some((child) => child.id === id)) return detail;
  return {
    ...detail,
    children: sortByName(detail.children.map((child) => (child.id === id ? created : child))),
  };
}

/**
 * The detail with folder `id` named `name` wherever it shows: the folder
 * itself, a link of the breadcrumb (any ancestor), or a sub-folder card,
 * which moves to its new place in natural order. Unchanged when absent.
 */
export function withRenamedFolder(detail: FolderDetail, id: string, name: string): FolderDetail {
  const isSelf = detail.folder.id === id && detail.folder.name !== name;
  const inBreadcrumb = detail.breadcrumb.some((item) => item.id === id && item.name !== name);
  const inChildren = detail.children.some((child) => child.id === id && child.name !== name);
  if (!isSelf && !inBreadcrumb && !inChildren) return detail;
  return {
    folder: isSelf ? { ...detail.folder, name } : detail.folder,
    breadcrumb: inBreadcrumb
      ? detail.breadcrumb.map((item) => (item.id === id ? { ...item, name } : item))
      : detail.breadcrumb,
    children: inChildren
      ? sortByName(detail.children.map((child) => (child.id === id ? { ...child, name } : child)))
      : detail.children,
  };
}
