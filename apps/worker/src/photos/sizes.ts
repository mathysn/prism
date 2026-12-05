/** Grid tiles are square: the thumbnail covers them at 400 px on its short side. */
export const THUMB_SHORT_SIDE = 400;
/** A panorama's thumbnail stops there, however thin it gets. */
export const THUMB_LONG_SIDE_MAX = 1200;
/** Previews (viewer) fit in a 2048 px square. */
export const PREVIEW_LONG_SIDE = 2048;

export interface Size {
  width: number;
  height: number;
}

function scaled({ width, height }: Size, scale: number): Size {
  const factor = Math.min(1, scale); // never enlarged
  return {
    width: Math.max(1, Math.round(width * factor)),
    height: Math.max(1, Math.round(height * factor)),
  };
}

export function thumbSize(size: Size): Size {
  const short = Math.min(size.width, size.height);
  const long = Math.max(size.width, size.height);
  return scaled(size, Math.min(THUMB_SHORT_SIDE / short, THUMB_LONG_SIDE_MAX / long));
}

export function previewSize(size: Size): Size {
  return scaled(size, PREVIEW_LONG_SIDE / Math.max(size.width, size.height));
}
