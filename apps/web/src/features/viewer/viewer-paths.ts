import { ROOT_FOLDER_ALIAS } from "@prism/shared";

/** The folder a viewer address belongs to: its id and whether it is the root. */
export interface ViewerFolder {
  id: string;
  parentId: string | null;
}

/**
 * Address of a media open in the viewer: `/f/:folderId/m/:mediaId`. The
 * root is written `root`, as its page is `/`: both are the same page, so
 * opening a media keeps the grid where it was.
 */
export function mediaUrl(folder: ViewerFolder, mediaId: string): string {
  const segment = folder.parentId === null ? ROOT_FOLDER_ALIAS : folder.id;
  return `/f/${segment}/m/${mediaId}`;
}

const VIEWER_PATH = /^\/f\/([^/]+)(?:\/m\/[^/]+)?\/?$/;

/**
 * Which page an address shows, ignoring the media open over it: `/f/x/m/y`
 * is the page `/f/x`, `/f/root/m/y` the page `/`. The shell remounts its
 * content only when this changes.
 */
export function pageKeyOf(pathname: string): string {
  const match = VIEWER_PATH.exec(pathname);
  if (!match) return pathname;
  const folderId = match[1] ?? "";
  return folderId === ROOT_FOLDER_ALIAS ? "/" : `/f/${folderId}`;
}

/** What the grid puts in the history entry of a media it opens. */
export interface ViewerLocationState {
  /** Opened from the grid: closing goes back in the history instead of adding an entry. */
  fromGrid: true;
}

export function isFromGrid(state: unknown): boolean {
  return (
    typeof state === "object" && state !== null && "fromGrid" in state && state.fromGrid === true
  );
}
