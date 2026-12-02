import { describe, expect, it } from "vitest";
import { isSafeReturnTo, returnToFrom, signInUrl } from "./redirect";

describe("sign-in redirect", () => {
  it("keeps the page to come back to", () => {
    expect(signInUrl("/f/abc?tri=nom")).toBe("/connexion?suite=%2Ff%2Fabc%3Ftri%3Dnom");
    expect(returnToFrom(new URLSearchParams("suite=%2Ff%2Fabc%3Ftri%3Dnom"))).toBe(
      "/f/abc?tri=nom",
    );
  });

  it("drops the home page and anything outside the app", () => {
    expect(signInUrl("/")).toBe("/connexion");
    expect(isSafeReturnTo("https://evil.example")).toBe(false);
    expect(isSafeReturnTo("//evil.example")).toBe(false);
    expect(isSafeReturnTo("/\\evil.example")).toBe(false);
    expect(returnToFrom(new URLSearchParams("suite=//evil.example"))).toBe("/");
    expect(returnToFrom(new URLSearchParams("suite=/connexion"))).toBe("/");
    expect(returnToFrom(new URLSearchParams())).toBe("/");
  });
});
