import type { FolderDetail } from "@prism/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { RouterProvider, createMemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { AppProviders } from "./app";
import { sessionQueryKey } from "./features/auth/use-session";
import { folderKeys } from "./features/folders/folder-api";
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

function renderAt(
  path: string,
  session?: { id: string; name: string; email: string } | null,
  folders: FolderDetail[] = [],
) {
  const queryClient = new QueryClient();
  if (session !== undefined) queryClient.setQueryData(sessionQueryKey, session);
  for (const detail of folders) {
    const id = detail.folder.parentId === null ? "root" : detail.folder.id;
    queryClient.setQueryData(folderKeys.detail(id), detail);
  }
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  return renderToStaticMarkup(
    <AppProviders queryClient={queryClient} theme={theme}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
}

const user = { id: "u1", name: "Mathys Nourry", email: "mathys@exemple.fr" };

const ROOT = "0b6f9c1e-6a3e-4f3b-9a59-1d2f3c4b5a60";
const CHILD = "5d2a7e40-3c1b-4b9e-8f7a-2e6d1c0b9a81";
const at = "2026-12-02T10:00:00.000Z";
const vacances = {
  id: CHILD,
  parentId: ROOT,
  name: "Vacances",
  createdAt: at,
  updatedAt: at,
  childCount: 0,
  mediaCount: 0,
};
const rootDetail: FolderDetail = {
  folder: { ...vacances, id: ROOT, parentId: null, name: "Dossiers", childCount: 3 },
  breadcrumb: [{ id: ROOT, name: "Dossiers" }],
  children: [vacances],
};
const childDetail: FolderDetail = {
  folder: vacances,
  breadcrumb: [
    { id: ROOT, name: "Dossiers" },
    { id: CHILD, name: "Vacances" },
  ],
  children: [],
};

describe("routes", () => {
  it("renders nothing but the background while the session loads", () => {
    expect(renderAt("/")).toContain('aria-busy="true"');
  });

  it("renders the shell for a signed-in user", () => {
    const html = renderAt("/", user);
    expect(html).toContain('aria-label="Fil d&#x27;Ariane"');
    expect(html).toContain(">Importer<");
    expect(html).toContain('aria-label="Compte de Mathys Nourry"');
    expect(html).toContain("Chargement du dossier");
  });

  it("shows the root folder at / with its sub-folders as links", () => {
    const html = renderAt("/", user, [rootDetail]);
    expect(html).toContain("<h1");
    expect(html).toContain("Mes photos</h1>");
    expect(html).toContain(`href="/f/${CHILD}"`);
    expect(html).toContain("Vacances");
    expect(html).toContain("3 dossiers");
  });

  it("opens a folder from its address /f/:id", () => {
    const html = renderAt(`/f/${CHILD}`, user, [childDetail]);
    expect(html).toContain("Vacances</h1>");
    expect(html).toContain("Ce dossier est vide");
    expect(html).toContain('href="/"');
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
