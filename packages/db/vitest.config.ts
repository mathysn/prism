import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    // Each test starts a PGlite database and applies the migrations: past
    // 10 s on a busy CI runner, where every test file does it in parallel.
    hookTimeout: 60_000,
  },
});
