import { describe, expect, it } from "vitest";
import type { UploadSummary } from "./upload-manager";
import { summaryText } from "./upload-panel";

const base: UploadSummary = {
  total: 40,
  done: 17,
  failed: 0,
  pending: 23,
  stalled: 0,
  bytesUploaded: 0,
  bytesTotal: 0,
  fraction: 0.42,
  speed: 4_100_000,
  remainingS: 170,
};

describe("summaryText", () => {
  it("shows count, speed and time left while sending (maquette D-Import)", () => {
    expect(summaryText(base, 0)).toEqual({
      title: "Import de 40 fichiers",
      figures: "17 / 40 · 4,1 Mo/s · 3 min restantes",
    });
    expect(summaryText({ ...base, speed: null, remainingS: null }, 0).figures).toBe("17 / 40");
  });

  it("sums up once done", () => {
    expect(summaryText({ ...base, pending: 0, done: 38, failed: 2 }, 1)).toEqual({
      title: "Import terminé",
      figures: "38 envoyés · 2 en échec · 1 refusé",
    });
  });

  it("says when nothing could be imported", () => {
    expect(summaryText({ ...base, total: 0, done: 0, pending: 0 }, 2)).toEqual({
      title: "Aucun fichier importé",
      figures: "2 fichiers refusés",
    });
  });

  it("says when every file waits for the network", () => {
    expect(summaryText({ ...base, stalled: 23, speed: null }, 0)).toEqual({
      title: "Connexion perdue",
      figures: "17 / 40 · reprise au retour du réseau",
    });
    // Some files still go: the usual figures.
    expect(summaryText({ ...base, stalled: 3 }, 0).title).toBe("Import de 40 fichiers");
  });
});
