import { z } from "zod";
import { idSchema, timestampSchema } from "./primitives";

/** Longest folder name, counted in characters (Unicode code points), after trimming. */
export const FOLDER_NAME_MAX_LENGTH = 255;

// C0 controls and DEL: invisible, and NUL is refused by PostgreSQL text columns.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/** Unicode code points, so an accented letter or a CJK character counts as one. */
function codePointLength(value: string): number {
  return Array.from(value).length;
}

/**
 * Single source of truth for folder names, used by the create and rename
 * payloads and the upload of whole folders.
 * Normalizes before checking: surrounding whitespace trimmed and Unicode in
 * NFC, so "Été" typed on macOS (NFD) and on Windows (NFC) is the same name
 * for the `(parent_id, name)` uniqueness constraint.
 */
export const folderNameSchema = z
  .string()
  .transform((value) => value.normalize("NFC").trim())
  .pipe(
    z
      .string()
      .min(1, "Le nom ne peut pas être vide.")
      .refine((value) => codePointLength(value) <= FOLDER_NAME_MAX_LENGTH, {
        error: `Le nom ne peut pas dépasser ${FOLDER_NAME_MAX_LENGTH} caractères.`,
      })
      .refine((value) => !value.includes("/"), {
        error: "Le nom ne peut pas contenir de « / ».",
      })
      .refine((value) => !CONTROL_CHARS.test(value), {
        error: "Le nom contient un caractère invisible.",
      }),
  );

/** Returns the normalized name, or the first problem as a French message. */
export function validateFolderName(
  name: string,
): { ok: true; name: string } | { ok: false; error: string } {
  const result = folderNameSchema.safeParse(name);
  if (result.success) return { ok: true, name: result.data };
  return { ok: false, error: result.error.issues[0]?.message ?? "Nom invalide." };
}

/** A folder as the API returns it. The materialized `path` stays server-side. */
export const folderSchema = z.object({
  id: idSchema,
  /** Null only for the user's root folder. */
  parentId: idSchema.nullable(),
  name: z.string(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type Folder = z.infer<typeof folderSchema>;

/** One link of the breadcrumb. */
export const breadcrumbItemSchema = z.object({
  id: idSchema,
  name: z.string(),
});
export type BreadcrumbItem = z.infer<typeof breadcrumbItemSchema>;

/** From the root down to the current folder, both included. */
export const breadcrumbSchema = z.array(breadcrumbItemSchema).min(1);
export type Breadcrumb = z.infer<typeof breadcrumbSchema>;

/** Alias of the signed-in user's root folder in `GET /folders/:id`. */
export const ROOT_FOLDER_ALIAS = "root";

/**
 * A folder with what its card shows: direct sub-folders and media.
 * Also the answer of `POST /folders` (201, both counts at 0) and of
 * `PATCH /folders/:id` (200).
 */
export const folderSummarySchema = folderSchema.extend({
  childCount: z.int().nonnegative(),
  mediaCount: z.int().nonnegative(),
});
export type FolderSummary = z.infer<typeof folderSummarySchema>;

/**
 * Response of `GET /folders/:id`: the folder, its breadcrumb and its
 * sub-folders sorted by `compareFolderNames` (natural order).
 */
export const folderDetailSchema = z.object({
  folder: folderSummarySchema,
  breadcrumb: breadcrumbSchema,
  children: z.array(folderSummarySchema),
});
export type FolderDetail = z.infer<typeof folderDetailSchema>;

// Natural order, French rules: "2" before "10", case and accents ignored.
const naturalCollator = new Intl.Collator("fr", { numeric: true, sensitivity: "base" });
// Tie-break for names equal at base level ("photos" and "Photos" can coexist).
const variantCollator = new Intl.Collator("fr", { numeric: true, sensitivity: "variant" });

/** Order of folders by name: natural ("2" before "10"), case-insensitive, stable. */
export function compareFolderNames(a: string, b: string): number {
  return naturalCollator.compare(a, b) || variantCollator.compare(a, b);
}

/** Body of `POST /folders`: 400 if the name breaks the rules, 409 if the parent already has it. */
export const createFolderInputSchema = z.object({
  parentId: idSchema,
  name: folderNameSchema,
});
export type CreateFolderInput = z.input<typeof createFolderInputSchema>;

/**
 * Body of `PATCH /folders/:id`, same name rules as the creation. Answer:
 * 200 `folderSummarySchema`; 400 bad name or root, 404, 409 name taken.
 */
export const renameFolderInputSchema = z.object({
  name: folderNameSchema,
});
export type RenameFolderInput = z.input<typeof renameFolderInputSchema>;
