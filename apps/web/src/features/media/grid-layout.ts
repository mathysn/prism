/** Smallest tile of the grid: from it, a wider grid gets one more column. */
export const MIN_TILE_PX = 112;
/** 3 columns on a phone, up to 8 on a wide screen (Verre MediaTile). */
export const MIN_COLUMNS = 3;
export const MAX_COLUMNS = 8;
/** Below this width (phones) the tiles are 3 px apart, else 6 px. */
const WIDE_FROM_PX = 600;

export interface GridLayout {
  columns: number;
  /** Space between two tiles, across and down. */
  gap: number;
  /** Side of a (square) tile. */
  tile: number;
  /** Height of a row of the virtualized grid: a tile and the gap under it. */
  rowHeight: number;
}

/** Columns and tile size of the media grid for a container `width` px wide. */
export function gridLayout(width: number): GridLayout {
  const gap = width < WIDE_FROM_PX ? 3 : 6;
  const fit = Math.floor((width + gap) / (MIN_TILE_PX + gap));
  const columns = Math.min(MAX_COLUMNS, Math.max(MIN_COLUMNS, fit));
  const tile = Math.max(0, (width - gap * (columns - 1)) / columns);
  return { columns, gap, tile, rowHeight: tile + gap };
}
