import { describe, expect, it } from "vitest";
import { emptyRootDetail, japonDetail } from "./folder-test-data";
import { checkNewFolderName, creationContext } from "./new-folder-dialog";

describe("creationContext", () => {
  it("names the path without the root, as the maquette", () => {
    expect(creationContext(japonDetail)).toBe("Dans Vacances › 2025 › Japon");
  });

  it("names the root Mes photos", () => {
    expect(creationContext(emptyRootDetail)).toBe("Dans Mes photos");
  });
});

describe("checkNewFolderName", () => {
  it("accepts a new name, normalized", () => {
    expect(checkNewFolderName("  Nara ", japonDetail)).toEqual({ ok: true, name: "Nara" });
  });

  it("applies the shared rules", () => {
    expect(checkNewFolderName("   ", japonDetail)).toEqual({
      ok: false,
      error: "Le nom ne peut pas être vide.",
    });
    expect(checkNewFolderName("a/b", japonDetail)).toEqual({
      ok: false,
      error: "Le nom ne peut pas contenir de « / ».",
    });
  });

  it("refuses a name already in the folder, saying where", () => {
    expect(checkNewFolderName("Tokyo ", japonDetail)).toEqual({
      ok: false,
      error: "Un dossier « Tokyo » existe déjà dans Japon.",
    });
  });

  it("leaves a name that differs only by case to the API, as the database does", () => {
    expect(checkNewFolderName("tokyo", japonDetail)).toEqual({ ok: true, name: "tokyo" });
  });
});
