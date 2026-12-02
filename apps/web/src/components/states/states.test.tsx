import { FolderOpen } from "lucide-react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApiRequestError } from "../../lib/api-client";
import { EmptyState } from "./empty-state";
import { QueryView } from "./query-view";

type Query = Parameters<typeof QueryView<string[]>>[0]["query"];

const query = (state: Partial<Query>): Query => ({
  data: undefined,
  error: null,
  isError: false,
  isRefetching: false,
  refetch: () => Promise.reject(new Error("not used")),
  ...state,
});

const render = (state: Partial<Query>) =>
  renderToStaticMarkup(
    <QueryView
      query={query(state)}
      isEmpty={(items) => items.length === 0}
      empty={<EmptyState icon={FolderOpen} title="Ce dossier est vide" />}
      errorTitle="Impossible de charger ce dossier"
    >
      {(items) => <ul>{items.join(",")}</ul>}
    </QueryView>,
  );

describe("QueryView", () => {
  it("shows skeletons while loading", () => {
    const html = render({});
    expect(html).toContain('role="status"');
    expect(html).toContain("Chargement…");
  });

  it("shows the error with its message and a retry", () => {
    const html = render({
      isError: true,
      error: new ApiRequestError("network", "Le serveur ne répond pas."),
    });
    expect(html).toContain('role="alert"');
    expect(html).toContain("Impossible de charger ce dossier");
    expect(html).toContain("Le serveur ne répond pas.");
    expect(html).toContain("Réessayer");
  });

  it("shows the empty state", () => {
    expect(render({ data: [] })).toContain("Ce dossier est vide");
  });

  it("keeps the data on screen when a refresh fails", () => {
    const html = render({ data: ["Kyoto"], isError: true, error: new Error("x") });
    expect(html).toContain("<ul>Kyoto</ul>");
  });
});
