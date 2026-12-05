import { fileURLToPath } from "node:url";

/** Photos of `apps/worker/fixtures` (see make-fixtures.py there). */
export type FixtureName = "rotated.jpg" | "no-exif.png" | "photo.heic";

export function fixture(name: FixtureName): string {
  return fileURLToPath(new URL(`../../../fixtures/${name}`, import.meta.url));
}
