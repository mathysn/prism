import { describe, expect, it } from "vitest";
import { describeFailure } from "./uppy-engine";

describe("describeFailure", () => {
  it("names the refusals of the server", () => {
    expect(describeFailure(415, "").short).toBe("Format refusé");
    expect(describeFailure(413, "").short).toBe("Trop volumineux");
    expect(describeFailure(401, "").short).toBe("Session expirée");
  });

  it("uses the API's message when there is one", () => {
    const body = JSON.stringify({ error: "not_found", message: "Ce dossier est introuvable." });
    expect(describeFailure(404, body)).toEqual({
      short: "Introuvable",
      long: "Ce dossier est introuvable.",
    });
    expect(describeFailure(500, "oops").long).toBe("L'envoi n'a pas abouti. Réessaie.");
  });

  it("says when the server did not answer", () => {
    expect(describeFailure(null, "").long).toMatch(/ne répond pas/);
  });
});
