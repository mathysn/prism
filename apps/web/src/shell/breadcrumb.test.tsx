import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { TooltipProvider } from "../components/ui/tooltip";
import { Breadcrumb, collapseCrumbs } from "./breadcrumb";

const crumbs = ["Mes photos", "Vacances", "2025", "Japon", "Osaka"].map((label, index) => ({
  label,
  to: index === 0 ? "/" : `/f/${label}`,
}));
const labels = (items: { label: string }[]) => items.map((item) => item.label);

describe("collapseCrumbs", () => {
  it("shows every level when nothing is hidden", () => {
    expect(collapseCrumbs(crumbs, 0)).toEqual({ head: crumbs, hidden: [], tail: [] });
  });

  it("hides the levels after the root first", () => {
    const parts = collapseCrumbs(crumbs, 2);
    expect(labels(parts.head)).toEqual(["Mes photos"]);
    expect(labels(parts.hidden)).toEqual(["Vacances", "2025"]);
    expect(labels(parts.tail)).toEqual(["Japon", "Osaka"]);
  });

  it("always keeps the root and the current folder", () => {
    const parts = collapseCrumbs(crumbs, 99);
    expect(labels(parts.head)).toEqual(["Mes photos"]);
    expect(labels(parts.hidden)).toEqual(["Vacances", "2025", "Japon"]);
    expect(labels(parts.tail)).toEqual(["Osaka"]);
  });

  it("has nothing to hide with two levels or fewer", () => {
    expect(collapseCrumbs(crumbs.slice(0, 2), 1).hidden).toEqual([]);
    expect(collapseCrumbs(crumbs.slice(0, 1), 1).hidden).toEqual([]);
  });
});

describe("Breadcrumb", () => {
  const html = renderToStaticMarkup(
    <TooltipProvider>
      <RouterProvider
        router={createMemoryRouter([{ path: "*", element: <Breadcrumb crumbs={crumbs} /> }])}
      />
    </TooltipProvider>,
  );

  it("links every level but the current one", () => {
    expect(html).toContain('href="/"');
    expect(html).toContain('href="/f/Japon"');
    expect(html).not.toContain('href="/f/Osaka"');
    expect(html).toMatch(/aria-current="page"[^>]*>Osaka</);
  });
});
