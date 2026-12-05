import { describe, expect, it } from "vitest";
import { describeFailure, isTransientFailure } from "./uppy-engine";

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

describe("isTransientFailure", () => {
  it("retries a lost connection and a server or tunnel that is down", () => {
    for (const status of [null, 0, 408, 409, 423, 429, 502, 503, 504]) {
      expect(isTransientFailure(status)).toBe(true);
    }
  });

  it("gives up on refusals and server bugs", () => {
    for (const status of [400, 401, 403, 404, 413, 415, 500]) {
      expect(isTransientFailure(status)).toBe(false);
    }
  });
});
