import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { type MediaStorage, OriginalMissingError } from "./media-storage";

/** In-memory storage for tests: put originals in `originals`, read derivatives from `derived`. */
export function createMemoryMediaStorage() {
  const originals = new Map<string, Buffer>();
  const derived = new Map<string, { body: Buffer; contentType: string }>();
  const storage: MediaStorage = {
    async downloadOriginal(key, path) {
      const body = originals.get(key);
      if (!body) throw new OriginalMissingError(key);
      await writeFile(path, body);
      return { sha256: createHash("sha256").update(body).digest("hex") };
    },
    putDerived(key, body, contentType) {
      derived.set(key, { body, contentType });
      return Promise.resolve();
    },
    async putDerivedFile(key, path, contentType) {
      derived.set(key, { body: await readFile(path), contentType });
    },
    getDerived(key) {
      return Promise.resolve(derived.get(key)?.body ?? null);
    },
  };
  return { storage, originals, derived };
}
