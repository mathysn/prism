import { describe, expect, it } from "vitest";
import { locationLabel } from "./folder-name-dialog";
import { JAPON_ID, emptyRootDetail, japonDetail, summary } from "./folder-test-data";
import {
  checkRenamedFolderName,
  renameTargetOfChild,
  renameTargetOfPage,
} from "./rename-folder-dialog";

const kyoto = japonDetail.children[0] ?? summary("x", "x");

describe("rename targets", () => {
  it("knows a card's parent and its other sub-folders", () => {
    const target = renameTargetOfChild(japonDetail, kyoto);
    expect(target.folder).toEqual({ id: kyoto.id, name: "Kyoto" });
    expect(locationLabel(target.parentPath)).toBe("Dans Vacances › 2025 › Japon");
    expect(target.siblingNames).toEqual(["Tokyo"]);
  });

  it("knows the page's parent, and its siblings only when the parent is loaded", () => {
    const alone = renameTargetOfPage(japonDetail, undefined);
    expect(alone?.folder).toEqual({ id: JAPON_ID, name: "Japon" });
    expect(alone && locationLabel(alone.parentPath)).toBe("Dans Vacances › 2025");
    expect(alone?.siblingNames).toBeNull();

    const parent = {
      ...emptyRootDetail,
      children: [
        summary(JAPON_ID, "Japon"),
        summary("c0000000-0000-4000-8000-0000000000cc", "Corée"),
      ],
    };
    expect(renameTargetOfPage(japonDetail, parent)?.siblingNames).toEqual(["Corée"]);
  });

  it("never renames the root", () => {
    expect(renameTargetOfPage(emptyRootDetail, undefined)).toBeNull();
  });
});

describe("checkRenamedFolderName", () => {
  const target = renameTargetOfChild(japonDetail, kyoto);

  it("accepts a new name, normalized, and the current one", () => {
    expect(checkRenamedFolderName("  Uji ", target)).toEqual({ ok: true, name: "Uji" });
    expect(checkRenamedFolderName("Kyoto", target)).toEqual({ ok: true, name: "Kyoto" });
    expect(checkRenamedFolderName("kyoto", target)).toEqual({ ok: true, name: "kyoto" });
  });

  it("applies the same rules as the creation", () => {
    expect(checkRenamedFolderName("  ", target)).toEqual({
      ok: false,
      error: "Le nom ne peut pas être vide.",
    });
    expect(checkRenamedFolderName("a/b", target)).toEqual({
      ok: false,
      error: "Le nom ne peut pas contenir de « / ».",
    });
    expect(checkRenamedFolderName("Tokyo", target)).toEqual({
      ok: false,
      error: "Un dossier « Tokyo » existe déjà dans Japon.",
    });
  });

  it("names the root Mes photos, and leaves unknown siblings to the API", () => {
    const top = renameTargetOfPage(
      { ...emptyRootDetail, folder: summary(JAPON_ID, "Japon", emptyRootDetail.folder.id) },
      { ...emptyRootDetail, children: [summary("y", "Corée")] },
    );
    expect(top && checkRenamedFolderName("Corée", top)).toEqual({
      ok: false,
      error: "Un dossier « Corée » existe déjà dans Mes photos.",
    });
    const alone = renameTargetOfPage(japonDetail, undefined);
    expect(alone && checkRenamedFolderName("Corée", alone)).toEqual({ ok: true, name: "Corée" });
  });
});
