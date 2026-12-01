import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { App } from "./app";

it("renders the app name", () => {
  expect(renderToStaticMarkup(<App />)).toContain("<h1>Prism</h1>");
});
