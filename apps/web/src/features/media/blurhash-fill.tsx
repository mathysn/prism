import { decode, isBlurhashValid } from "blurhash";
import { useEffect, useRef } from "react";
import { cn } from "../../lib/cn";

/** Side of the decoded blurhash, stretched over the tile: a few colors, so small is enough. */
const BLURHASH_SIZE = 24;
/** Decoded blurhashes kept for tiles scrolled back into view. */
const CACHE_SIZE = 2000;
const decoded = new Map<string, Uint8ClampedArray<ArrayBuffer>>();

/** Pixels of a blurhash, decoded once (null when it is not one). */
function pixelsOf(hash: string): Uint8ClampedArray<ArrayBuffer> | null {
  const cached = decoded.get(hash);
  if (cached) return cached;
  if (!isBlurhashValid(hash).result) return null;
  const pixels = new Uint8ClampedArray(decode(hash, BLURHASH_SIZE, BLURHASH_SIZE));
  if (decoded.size >= CACHE_SIZE) {
    const oldest = decoded.keys().next();
    if (!oldest.done) decoded.delete(oldest.value);
  }
  decoded.set(hash, pixels);
  return pixels;
}

/** The blurhash of a media, drawn small and stretched: shown until its thumbnail loads. */
export function BlurhashFill({ hash, className }: { hash: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = ref.current?.getContext("2d");
    const pixels = pixelsOf(hash);
    if (!context || !pixels) return;
    context.putImageData(new ImageData(pixels, BLURHASH_SIZE, BLURHASH_SIZE), 0, 0);
  }, [hash]);
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      width={BLURHASH_SIZE}
      height={BLURHASH_SIZE}
      className={cn("absolute inset-0 size-full", className)}
    />
  );
}
