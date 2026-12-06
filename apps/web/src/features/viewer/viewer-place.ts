import type { Media, MediaDetail } from "@prism/shared";

/**
 * Where the media shown sits in the folder's grid: its position (0-based)
 * among `total`, and the media around it, nearest first on both sides.
 */
export interface ViewerPlace {
  current: Media;
  index: number;
  total: number;
  previous: Media[];
  next: Media[];
}

/**
 * The place of `mediaId` read from `anchor`, the last media whose details
 * loaded: the media itself or one of its neighbors. So the viewer moves to
 * the next media at once, before that one's own details arrive. Null when
 * the media is not around the anchor (an address opened directly).
 */
export function placeOf(anchor: MediaDetail, mediaId: string): ViewerPlace | null {
  const { previous, next, index, total } = anchor.siblings;
  const line: Media[] = [...previous].reverse();
  line.push(anchor, ...next);
  const at = line.findIndex((media) => media.id === mediaId);
  const current = line[at];
  if (!current) return null;
  return {
    current,
    index: index - previous.length + at,
    total,
    previous: line.slice(0, at).reverse(),
    next: line.slice(at + 1),
  };
}
