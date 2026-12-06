import type { Media, MediaDetail, MediaVariant } from "@prism/shared";

/** A 1 × 1 AVIF: the browser decodes it or not. */
const AVIF_PROBE =
  "data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAAB0AAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAIAAAACAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQ0MAAAAABNjb2xybmNseAACAAIAAYAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACVtZGF0EgAKCBgANogQEAwgMg8f8D///8WfhwB8+ErK42A=";

let avif: Promise<boolean> | null = null;

/** Whether the browser reads AVIF, tested once. */
export function supportsAvif(): Promise<boolean> {
  avif ??= new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      resolve(image.naturalWidth > 0);
    };
    image.onerror = () => {
      resolve(false);
    };
    image.src = AVIF_PROBE;
  });
  return avif;
}

/**
 * The large picture of a media in the viewer: the 2048 px preview of a
 * photo, AVIF when the browser reads it, else WebP; the poster of a video.
 */
export function previewOf(detail: MediaDetail, readsAvif: boolean): MediaVariant | null {
  const variant = (kind: MediaVariant["kind"]) =>
    detail.variants.find((item) => item.kind === kind) ?? null;
  if (detail.type === "video") return variant("poster");
  return (readsAvif ? variant("preview_avif") : null) ?? variant("preview_webp");
}

/**
 * Size the picture of a media is laid out at: the media's own, else its
 * preview's or thumbnail's (same proportions), else null (not processed).
 */
export function pictureSize(
  media: Media,
  detail: MediaDetail | undefined,
): { width: number; height: number } | null {
  if (media.width !== null && media.height !== null) {
    return { width: media.width, height: media.height };
  }
  const variant = detail?.variants.find((item) => item.width !== null && item.height !== null);
  if (variant?.width && variant.height) return { width: variant.width, height: variant.height };
  return null;
}

/** Pictures already asked for: kept by the browser's cache (the URL stays the same 5 min). */
const preloaded = new Set<string>();
/** Bounded, so a long visit does not keep thousands of entries. */
const MAX_PRELOADED = 200;

/** Loads a picture ahead of time, so that it shows at once when its media comes. */
export function preloadImage(url: string): void {
  if (preloaded.has(url)) return;
  if (preloaded.size >= MAX_PRELOADED) {
    const oldest = preloaded.values().next();
    if (!oldest.done) preloaded.delete(oldest.value);
  }
  preloaded.add(url);
  const image = new Image();
  image.decoding = "async";
  image.src = url;
}
