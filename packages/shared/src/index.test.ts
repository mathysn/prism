import { expect, it } from "vitest";
import { APP_NAME } from "./index";

it("exposes the application name", () => {
  expect(APP_NAME).toBe("Prism");
});
