import { describe, expect, it } from "vitest";
import { signInErrorMessage } from "./sign-in-messages";

describe("signInErrorMessage", () => {
  it("says the credentials are wrong without telling which one", () => {
    expect(signInErrorMessage({ ok: false, reason: "invalid", remaining: 4 })).toBe(
      "Email ou mot de passe incorrect.",
    );
  });

  it("warns before the pause, as in the mockup", () => {
    expect(signInErrorMessage({ ok: false, reason: "invalid", remaining: 2 })).toBe(
      "Email ou mot de passe incorrect. Encore 2 essais avant une pause d'une minute.",
    );
    expect(signInErrorMessage({ ok: false, reason: "invalid", remaining: 1 })).toContain(
      "Encore 1 essai avant",
    );
    expect(signInErrorMessage({ ok: false, reason: "invalid", remaining: 0 })).toContain(
      "Nouvel essai possible dans une minute.",
    );
  });

  it("gives the wait when rate limited", () => {
    expect(signInErrorMessage({ ok: false, reason: "rate_limited", retryAfterS: 60 })).toBe(
      "Trop de tentatives. Réessaie dans une minute.",
    );
    expect(signInErrorMessage({ ok: false, reason: "rate_limited", retryAfterS: 12 })).toBe(
      "Trop de tentatives. Réessaie dans 12 s.",
    );
  });

  it("explains a network or server failure", () => {
    expect(signInErrorMessage({ ok: false, reason: "unavailable" })).toMatch(/serveur/);
  });
});
