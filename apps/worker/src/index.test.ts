import { expect, it } from "vitest";
import { SERVICE_NAME } from "./index";

it("builds its name from the shared package", () => {
  expect(SERVICE_NAME).toBe("Prism worker");
});
