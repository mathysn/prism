import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { RouterProvider, createMemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { AppProviders } from "./app";
import { sessionQueryKey } from "./features/auth/use-session";
import { LoginPage } from "./features/auth/login-page";
import { routes } from "./router";
import type { ThemeController } from "./theme/theme";

const theme: ThemeController = {
  getPreference: () => "system",
  getTheme: () => "light",
  setPreference: () => undefined,
  subscribe: () => () => undefined,
  dispose: () => undefined,
};

function renderAt(path: string, session?: { id: string; name: string; email: string } | null) {
  const queryClient = new QueryClient();
  if (session !== undefined) queryClient.setQueryData(sessionQueryKey, session);
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  return renderToStaticMarkup(
    <AppProviders queryClient={queryClient} theme={theme}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
}

const user = { id: "u1", name: "Mathys Nourry", email: "mathys@exemple.fr" };

describe("routes", () => {
  it("renders nothing but the background while the session loads", () => {
    expect(renderAt("/")).toContain('aria-busy="true"');
  });

  it("renders the shell for a signed-in user", () => {
    const html = renderAt("/", user);
    expect(html).toContain('aria-label="Fil d&#x27;Ariane"');
    expect(html).toContain(">Importer<");
    expect(html).toContain('aria-label="Compte de Mathys Nourry"');
    expect(html).toContain("Tes dossiers arrivent ici");
  });

  it("shows the not-found page inside the shell", () => {
    const html = renderAt("/nulle-part", user);
    expect(html).toContain("Cette page n&#x27;existe pas");
    expect(html).toContain('aria-label="Navigation principale"');
  });

  it("shows the sign-in page without a session", () => {
    expect(renderAt("/connexion", null)).toContain("Bon retour");
  });
});

describe("LoginPage", () => {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <LoginPage onSignedIn={() => Promise.resolve()} />
    </QueryClientProvider>,
  );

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
