import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    // The video tests run ffmpeg.
    testTimeout: 60_000,
    // Each media test starts a PGlite database and applies the migrations:
    // over 10 s on a CI runner busy with ffmpeg and sharp in the other files.
    hookTimeout: 60_000,
  },
});
