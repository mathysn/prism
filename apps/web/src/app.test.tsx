import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "./app";
import { LoginPage } from "./features/auth/login-page";

describe("App", () => {
  it("renders nothing but the background while the session loads", () => {
    expect(renderToStaticMarkup(<App />)).toContain('aria-busy="true"');
  });
});

describe("LoginPage", () => {
  const html = renderToStaticMarkup(<LoginPage onSignedIn={() => Promise.resolve()} />);

  it("labels both fields and names the action", () => {
    expect(html).toMatch(/<label for="[^"]+"[^>]*>Email<\/label>/);
    expect(html).toMatch(/<label for="[^"]+"[^>]*>Mot de passe<\/label>/);
    expect(html).toMatch(/autocomplete="current-password"/i);
    expect(html).toContain(">Se connecter<");
  });

  it("offers no sign-up", () => {
    expect(html).toContain("Demande à l&#x27;administrateur d&#x27;en créer un.");
    expect(html).not.toMatch(/inscri|créer un compte/i);
  });
});
