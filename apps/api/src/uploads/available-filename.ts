/**
 * Name conflicts in a folder (spec, "Conflits de nom"): an upload whose name
 * is taken gets the first free suffix, « IMG_0001 (1).jpg », « (2) »…
 */

/** `name` cut before its extension: "IMG.tar.gz" gives ["IMG.tar", ".gz"], ".env" gives [".env", ""]. */
export function splitExtension(name: string): [base: string, extension: string] {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return [name, ""];
  return [name.slice(0, dot), name.slice(dot)];
}

export function suffixedFilename(name: string, n: number): string {
  const [base, extension] = splitExtension(name);
  return `${base} (${n})${extension}`;
}

/** `name` if free, else the first « name (n) » that is not in `taken`. */
export function availableFilename(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  for (let n = 1; ; n++) {
    const candidate = suffixedFilename(name, n);
    if (!taken.has(candidate)) return candidate;
  }
}
