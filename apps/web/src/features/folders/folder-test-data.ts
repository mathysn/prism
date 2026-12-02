import type { FolderDetail, FolderSummary } from "@prism/shared";

/** Small folder tree for the unit tests of the folder feature. */
export const ROOT_ID = "0b6f9c1e-6a3e-4f3b-9a59-1d2f3c4b5a60";
export const JAPON_ID = "5d2a7e40-3c1b-4b9e-8f7a-2e6d1c0b9a81";
const at = "2026-12-02T10:00:00.000Z";

export function summary(
  id: string,
  name: string,
  parentId: string | null = JAPON_ID,
): FolderSummary {
  return { id, parentId, name, createdAt: at, updatedAt: at, childCount: 0, mediaCount: 0 };
}

/** Japon (in Vacances › 2025) with Kyoto and Tokyo. */
export const japonDetail: FolderDetail = {
  folder: { ...summary(JAPON_ID, "Japon", "a1a1a1a1-0000-4000-8000-000000000001"), childCount: 2 },
  breadcrumb: [
    { id: ROOT_ID, name: "Dossiers" },
    { id: "a0a0a0a0-0000-4000-8000-000000000000", name: "Vacances" },
    { id: "a1a1a1a1-0000-4000-8000-000000000001", name: "2025" },
    { id: JAPON_ID, name: "Japon" },
  ],
  children: [
    summary("c0000000-0000-4000-8000-00000000000a", "Kyoto"),
    summary("c0000000-0000-4000-8000-00000000000b", "Tokyo"),
  ],
};

/** The root with no sub-folder. */
export const emptyRootDetail: FolderDetail = {
  folder: summary(ROOT_ID, "Dossiers", null),
  breadcrumb: [{ id: ROOT_ID, name: "Dossiers" }],
  children: [],
};
