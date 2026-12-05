import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    // The video tests run ffmpeg.
    testTimeout: 60_000,
  },
});
